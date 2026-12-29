#pragma once

#include <QDate>
#include <QFileSystemWatcher>
#include <QJsonArray>
#include <QJsonObject>
#include <QObject>
#include <QTimer>
#include <QVariantList>

class Backend : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList tasks READ tasks NOTIFY changed)
    Q_PROPERTY(QString error READ error NOTIFY changed)

public:
    explicit Backend(QObject *parent = nullptr);

    QVariantList tasks() const { return m_tasks; }
    QString error() const { return m_error; }
    QJsonObject undoState() const { return m_undo; }
    void restoreUndo(const QJsonObject &state) { m_undo = state; }
    bool apply(const QJsonArray &patches);
    Q_INVOKABLE bool act(QString id, QString action);
    Q_INVOKABLE void refresh();

signals:
    void changed();

private:
    void publish(const QJsonObject &records);
    void fail(const QString &message);

    QString m_directory;
    QFileSystemWatcher m_watcher;
    QDate m_day;
    QTimer m_midnight;
    QJsonObject m_undo;
    QVariantList m_tasks;
    QString m_error;
};
