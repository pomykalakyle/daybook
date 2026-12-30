#include "backend.h"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLockFile>
#include <QRegularExpression>
#include <QSaveFile>
#include <QSet>
#include <QStandardPaths>
#include <QUrl>

#include <algorithm>

namespace {

// The reason for doing the task describes its impact.
const QMap<QString, QString> explanations{
    {"impact", "reason"}, {"urgency", "urgencyReason"}, {"effort", "effortReason"}};

QJsonObject readTasks(const QString &path) {
    QFile file(path);
    if (!file.exists())
        return {};
    if (!file.open(QIODevice::ReadOnly))
        throw file.errorString();
    const auto doc = QJsonDocument::fromJson(file.readAll());
    if (!doc.isObject() || file.error() != QFileDevice::NoError)
        throw QStringLiteral("Cannot read the task file. No changes saved.");
    const auto tasks = doc.object();
    for (auto it = tasks.begin(); it != tasks.end(); ++it) {
        const auto row = it.value().toObject();
        if (row["id"] != it.key() || row["revision"].toInt() < 1 || row["history"].toArray().isEmpty())
            throw QStringLiteral("Invalid task record. No changes saved.");
    }
    return tasks;
}

QDate date(const QJsonObject &row, const QString &key) { return QDate::fromString(row[key].toString(), Qt::ISODate); }

QString state(const QJsonObject &row, QDate today) {
    const QString status = row["status"].toString();
    if ((status == "open" || status == "later") && date(row, "available").isValid())
        return date(row, "available") > today ? "later" : "open";
    return status;
}

void checkText(const QJsonObject &row, const QString &key, int limit) {
    const auto text = row[key].toString();
    if (text.trimmed().isEmpty() || text.size() > limit || text.contains('\n') || text.contains('\r'))
        throw QString("Expected a short, single line for %1.").arg(key);
}

void validate(const QJsonObject &row) {
    for (const auto key : {"title", "source"})
        checkText(row, key, 200);
    if (row.contains("goal"))
        checkText(row, "goal", 200);
    const auto next = row["next"].toString();
    if (next.trimmed().isEmpty() || next.size() > 500)
        throw QStringLiteral("Expected a next step of up to 500 characters.");
    QSet<QString> reasons;
    for (auto it = explanations.cbegin(); it != explanations.cend(); ++it) {
        const auto key = it.key();
        checkText(row, it.value(), 500);
        const auto reason = row[it.value()].toString().simplified().toCaseFolded();
        if (reasons.contains(reason))
            throw QStringLiteral("Give each rating its own explanation.");
        reasons.insert(reason);
        if (row[key].toInt() < 1 || row[key].toInt() > 5)
            throw QString("Expected %1 between 1 and 5.").arg(key);
    }
    if (!QStringList{"open", "waiting", "later", "done", "dismissed"}.contains(row["status"].toString()))
        throw QStringLiteral("Invalid task status.");
    for (const auto key : {"due", "available"}) {
        if (row.contains(key) &&
            (!date(row, key).isValid() || date(row, key).toString(Qt::ISODate) != row[key].toString()))
            throw QString("Expected YYYY-MM-DD for %1.").arg(key);
    }
    if (row["status"] == "later" && !row.contains("available"))
        throw QStringLiteral("Scheduled tasks require a start date in available.");
    if (row.contains("due") && date(row, "available") > date(row, "due"))
        throw QStringLiteral("Availability must be on or before the due date.");
    if (row.contains("repeatDays") &&
        (row["repeatDays"].toInt() < 1 || (!row.contains("available") && !row.contains("due"))))
        throw QStringLiteral("A repeat interval needs a positive number of days and a start or due date.");
    if (row.contains("link")) {
        const QUrl url(row["link"].toString(), QUrl::StrictMode);
        if (!url.isValid() || url.host().isEmpty() || !url.userInfo().isEmpty() ||
            (url.scheme() != "https" && url.scheme() != "t3-thread"))
            throw QStringLiteral("Use an HTTPS or T3 thread link.");
    }
}

void validateTasks(const QJsonObject &records) {
    for (const auto &record : records)
        validate(record.toObject());
}

// Keep the original dates so the user can undo a mistaken completion.
void advance(QJsonObject &row, QDate today) {
    const int days = row["repeatDays"].toInt();
    const auto start = date(row, "available");
    const auto due = date(row, "due");
    const QDate anchor = start.isValid() ? start : due;
    const auto periods = std::max<qint64>(1, anchor.daysTo(today) / days + 1);
    QJsonObject previous;
    for (const auto key : {"available", "due"}) {
        if (row.contains(key))
            previous[key] = row[key];
    }
    row["previous"] = previous;
    row["available"] = anchor.addDays(periods * days).toString(Qt::ISODate);
    if (due.isValid())
        row["due"] = due.addDays(periods * days).toString(Qt::ISODate);
    row["status"] = "open";
}

void update(QJsonObject &records, QJsonObject patch, QDateTime now) {
    static const QRegularExpression slug(R"(^[a-z0-9]+(-[a-z0-9]+)*$)");
    const auto id = patch.take("id").toString();
    if (!slug.match(id).hasMatch() || id.size() > 120)
        throw QStringLiteral("Use a lowercase task ID with words separated by hyphens.");
    const auto before = records.value(id).toObject();
    const bool create = before.isEmpty();
    const auto revision = patch.take("revision");
    if (revision != before.value("revision"))
        throw QString("Missing or stale revision for %1. Read the list and retry.").arg(id);

    auto row = before;
    row["id"] = id;
    if (create)
        row["status"] = "open";
    if (patch.contains("event"))
        checkText(patch, "event", 500);
    QString event = patch.take("event").toString();
    auto at = now;
    if (patch.contains("at")) {
        at = QDateTime::fromString(patch.take("at").toString(), Qt::ISODate);
        if (!at.isValid() || at > now)
            throw QStringLiteral("Expected an ISO event timestamp in the past.");
    }
    const auto today = now.date();
    const auto requested = patch.value("status").toString();
    // Local checkoffs should add their own evidence without displacing the original source link.
    if (patch.contains("eventSource"))
        checkText(patch, "eventSource", 200);
    const auto eventSource = patch.take("eventSource");
    const bool completing = requested == "done" && before["status"] != "done";
    const bool undo = requested == "open" && before.contains("previous") && state(before, today) == "later";
    if (requested == "open" && !patch.contains("available") && date(before, "available") > today) {
        if (before.contains("repeatDays") && !before.contains("due"))
            row["available"] = today.toString(Qt::ISODate);
        else
            row.remove("available");
    }
    if (undo) {
        row.remove("available");
        row.remove("due");
        const auto previous = before["previous"].toObject();
        for (auto it = previous.begin(); it != previous.end(); ++it)
            row[it.key()] = it.value();
    }

    for (auto it = explanations.cbegin(); it != explanations.cend(); ++it) {
        if (patch.contains(it.key()) && patch.value(it.key()) != before.value(it.key()) &&
            !patch.contains(it.value()))
            throw QString("Include %1 when changing %2.").arg(it.value(), it.key());
    }
    static const auto fields = QStringList{"title", "next", "source", "goal", "link", "due", "available",
                                           "repeatDays", "status"}
                               + explanations.keys() + explanations.values();
    for (auto it = patch.begin(); it != patch.end(); ++it) {
        if (!fields.contains(it.key()))
            throw QStringLiteral("Unknown update field. See daybook help.");
        if (it.value().isNull())
            row.remove(it.key());
        else
            row[it.key()] = it.value();
    }
    if (undo || row.value("due") != before.value("due") || row.value("available") != before.value("available") ||
        row.value("repeatDays") != before.value("repeatDays"))
        row.remove("previous");
    validate(row);
    if (row.contains("goal"))
        row["goal"] = row.value("goal").toString().simplified();
    if (completing && row.contains("repeatDays")) {
        if (before.contains("previous") && state(before, today) == "later")
            throw QStringLiteral("That occurrence is already complete.");
        advance(row, today);
        validate(row);
    }
    auto history = before["history"].toArray();
    if (row == before && (event.isEmpty() || event == history.first().toObject()["text"].toString()))
        return;
    if (event.isEmpty()) {
        const auto current = state(row, today);
        const auto previous = state(before, today);
        if (completing)
            event = "Completed";
        else if (create)
            event = "Added";
        else if (requested == "dismissed")
            event = "Dismissed";
        else if (current == "later" && previous != "later")
            event = "Scheduled";
        else if (current == "open" && (undo || previous != "open"))
            event = "Reopened";
        else if (current != previous)
            event = "Moved to " + current;
        else
            event = "Updated";
    }
    const auto stamp = at.toUTC().toString(Qt::ISODateWithMs);
    int index = 0;
    while (index < history.size() && history.at(index).toObject()["at"].toString() > stamp)
        ++index;
    history.insert(index, QJsonObject{{"at", stamp},
                                      {"text", event},
                                      {"source", eventSource.isUndefined() ? row.value("source") : eventSource}});
    row["history"] = history;
    row["revision"] = before["revision"].toInt() + 1;
    records[id] = row;
}

} // namespace

Backend::Backend(QObject *parent)
    : QObject(parent), m_directory(qEnvironmentVariable(
                           "DAYBOOK_DIR", QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation) + "/daybook")) {
    // QSaveFile replaces the inode. Watch the directory to survive every replacement.
    if (m_directory.isEmpty() || !QDir().mkpath(m_directory, QFile::ReadOwner | QFile::WriteOwner | QFile::ExeOwner) ||
        !m_watcher.addPath(m_directory)) {
        fail(tr("Cannot open the task directory."));
        return;
    }
    connect(&m_watcher, &QFileSystemWatcher::directoryChanged, this, &Backend::refresh);
    m_midnight.setSingleShot(true);
    m_midnight.setTimerType(Qt::PreciseTimer);
    connect(&m_midnight, &QTimer::timeout, this, &Backend::refresh);
    refresh();
}

void Backend::refresh() {
    if (m_watcher.directories().isEmpty()) {
        fail(tr("Cannot open the task directory."));
        return;
    }
    const auto now = QDateTime::currentDateTime();
    m_midnight.start(int(now.msecsTo(now.date().addDays(1).startOfDay()) + 100));
    try {
        const auto records = readTasks(m_directory + "/tasks.json");
        validateTasks(records);
        publish(records);
    } catch (const QString &message) {
        fail(message);
    }
}

void Backend::fail(const QString &message) {
    if (m_error != message) {
        m_error = message;
        emit changed();
    }
}

void Backend::publish(const QJsonObject &records) {
    const auto today = QDate::currentDate();
    QVariantList tasks;
    for (const auto &value : records) {
        const auto row = value.toObject();
        auto result = row.toVariantMap();
        const auto due = date(row, "due");
        const auto days = due.isValid() ? today.daysTo(due) : 15;
        const int floor = days <= 3 ? 4 : days <= 7 ? 3 : days <= 14 ? 2 : 1;
        const auto urgency = std::max(floor, row["urgency"].toInt());
        result["status"] = state(row, today);
        result["baseUrgency"] = row["urgency"].toInt();
        result["urgency"] = urgency;
        const int effort = row["effort"].toInt();
        const double multiplier = effort == 1 ? 2.0 : effort == 2 ? 1.5 : 1.0;
        result["score"] = row["impact"].toInt() * urgency * multiplier;
        result["canUndo"] = row.contains("previous") && result["status"] == "later";
        result.remove("previous");
        tasks.append(result);
    }
    std::stable_sort(tasks.begin(), tasks.end(), [](const QVariant &a, const QVariant &b) {
        const auto left = a.toMap(), right = b.toMap();
        const bool leftNow = left.value("urgency").toInt() == 5;
        const bool rightNow = right.value("urgency").toInt() == 5;
        if (leftNow != rightNow)
            return leftNow;
        const double delta = left.value("score").toDouble() - right.value("score").toDouble();
        if (delta != 0)
            return delta > 0;
        const int effort = left.value("effort").toInt() - right.value("effort").toInt();
        if (effort != 0)
            return effort < 0;
        return left.value("due", "9999-12-31").toString() < right.value("due", "9999-12-31").toString();
    });
    if (m_tasks != tasks || m_day != today || !m_error.isEmpty()) {
        m_day = today;
        m_tasks = tasks;
        m_error.clear();
        emit changed();
    }
}

bool Backend::apply(const QJsonArray &patches) {
    if (m_directory.isEmpty() || m_watcher.directories().isEmpty()) {
        fail(tr("Cannot open the task directory."));
        return false;
    }
    const auto path = m_directory + "/tasks.json";
    QLockFile lock(path + ".lock");
    if (!lock.tryLock(1000)) {
        fail(tr("Cannot lock the task file. Try again."));
        return false;
    }
    try {
        auto records = readTasks(path);
        const auto original = records;
        const auto now = QDateTime::currentDateTime();
        for (const auto &patch : patches)
            update(records, patch.toObject(), now);
        // A batch may supply missing explanations. Never publish a partial set.
        validateTasks(records);
        if (records != original) {
            QSaveFile output(path);
            output.setDirectWriteFallback(false);
            const auto bytes = QJsonDocument(records).toJson(QJsonDocument::Compact);
            if (!output.open(QIODevice::WriteOnly) || !output.setPermissions(QFile::ReadOwner | QFile::WriteOwner) ||
                output.write(bytes) != bytes.size() || !output.commit())
                throw output.errorString();
        }
        lock.unlock();
        publish(records);
        return true;
    } catch (const QString &message) {
        fail(message);
        return false;
    }
}

bool Backend::act(QString id, QString action) {
    if (action == "undo") {
        if (m_undo.value("id") != id || !apply({m_undo}))
            return false;
        m_undo = {};
        return true;
    }
    static const QMap<QString, QString> states{{"done", "done"}, {"dismiss", "dismissed"}, {"reopen", "open"}};
    if (!states.contains(action))
        return false;
    const auto snapshot = tasks();
    for (const auto &item : snapshot) {
        const auto row = item.toMap();
        if (row.value("id").toString() != id)
            continue;
        const auto revision = row.value("revision").toInt();
        if (!apply({QJsonObject{
                {"id", id}, {"revision", revision}, {"status", states.value(action)}, {"eventSource", "Daybook"}}}))
            return false;
        // Undo restores waiting and scheduled tasks to the same group, even after a recurring completion.
        m_undo = {{"id", id},
                  {"revision", revision + 1},
                  {"status", row.value("status").toString()},
                  {"available", QJsonValue::fromVariant(row.value("available"))},
                  {"due", QJsonValue::fromVariant(row.value("due"))},
                  {"eventSource", "Daybook"},
                  {"event", action == "done" ? "Completion undone" : "Dismissal undone"}};
        return true;
    }
    return false;
}
