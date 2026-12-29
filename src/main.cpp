#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QJsonDocument>
#include <QSettings>
#include <QSocketNotifier>
#include <cerrno>
#include <cstdio>
#include <unistd.h>

#include "backend.h"
#include "cli.h"
#include "theme.h"
#include "translator.h"

// A private pipe to the Electron main process keeps the CLI and desktop
// on the same locking, ranking, history and undo implementation.
static void send(const QJsonObject &message) {
    const auto line = QJsonDocument(message).toJson(QJsonDocument::Compact) + '\n';
    std::fwrite(line.constData(), 1, line.size(), stdout);
    std::fflush(stdout);
}

class Store : public QObject {
public:
    Store() {
        connect(&backend, &Backend::changed, this, &Store::changed);
        connect(&translator, &Translator::changed, this, &Store::changed);
        connect(&theme, &Theme::changed, this, &Store::changed);
        qApp->installTranslator(&translator);
        connect(&input, &QSocketNotifier::activated, this, &Store::readRequests);
    }

private:
    void changed() { send({{"changed", true}}); }

    void readRequests() {
        char buffer[4096];
        const auto count = ::read(STDIN_FILENO, buffer, sizeof(buffer));
        if (count < 0 && errno == EINTR)
            return;
        if (count <= 0) {
            QCoreApplication::quit();
            return;
        }
        pending.append(buffer, count);
        while (true) {
            const auto newline = pending.indexOf('\n');
            if (newline < 0)
                break;
            const auto request = QJsonDocument::fromJson(pending.left(newline)).object();
            pending.remove(0, newline + 1);
            send({{"result", handle(request)}});
        }
    }

    QJsonValue handle(const QJsonObject &request) {
        const auto method = request["method"].toString();
        if (method == "snapshot")
            return QJsonObject::fromVariantMap(snapshot());
        if (method == "checkpoint")
            return backend.undoState();
        if (method == "resume") {
            backend.restoreUndo(request["undo"].toObject());
            backend.refresh();
            return true;
        }
        if (method == "act")
            return act(request["id"].toString(), request["revision"].toInt(), request["action"].toString());
        if (method == "refresh")
            backend.refresh();
        if (method == "save") {
            QSettings settings;
            for (const auto key : {"schemeName", "explain", "ratio", "vertical"})
                settings.setValue(key, request[key].toVariant());
        }
        return true;
    }

    QVariantMap snapshot() const {
        QVariantMap preferences, labels;
        const QSettings settings;
        for (const auto key : {"schemeName", "explain", "ratio", "vertical"}) {
            if (settings.contains(key))
                preferences[key] = settings.value(key);
        }
        QFile file(":/i18n/en.json");
        if (!file.open(QIODevice::ReadOnly))
            qWarning("Cannot open the language catalog.");
        const auto keys = QJsonDocument::fromJson(file.readAll()).object().keys();
        for (const auto &key : keys)
            labels[key] = QCoreApplication::translate("Daybook", key.toUtf8().constData());
        return {{"tasks", backend.tasks()}, {"error", backend.error()}, {"preferences", preferences},
                {"labels", labels}, {"language", translator.language()}, {"radius", theme.radius()}};
    }

    bool act(const QString &id, int revision, const QString &action) {
        const auto rows = backend.tasks();
        for (const auto &entry : rows) {
            const auto row = entry.toMap();
            if (row["id"] == id && row["revision"].toInt() == revision)
                return backend.act(id, action);
        }
        changed();
        return false;
    }

    QSocketNotifier input{STDIN_FILENO, QSocketNotifier::Read};
    QByteArray pending;
    Translator translator;
    Backend backend;
    Theme theme;
};

int main(int argc, char *argv[]) {
    QCoreApplication app(argc, argv);
    app.setApplicationName("daybook");
    app.setOrganizationName("Daybook");
    const auto args = app.arguments().mid(1);
    if (args == QStringList{"--store"}) {
        Store store;
        return app.exec();
    }
    if (!args.isEmpty() && args.first() != "open")
        return runCli(args);

    const auto dir = QDir::cleanPath(app.applicationDirPath() + "/../lib/daybook");
    const auto runtime = QFile::encodeName(dir + "/runtime/electron");
    const auto main = QFile::encodeName(dir + "/main.cjs");
    qunsetenv("ELECTRON_RUN_AS_NODE");
    ::execl(runtime.constData(), "daybook", "--class=daybook", "--name=daybook", main.constData(), nullptr);
    std::perror("Cannot start Daybook");
    return 1;
}
