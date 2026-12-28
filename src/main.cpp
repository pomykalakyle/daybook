#include <QApplication>
#include <QDir>
#include <QFile>
#include <QIcon>
#include <QJsonDocument>
#include <QKeyEvent>
#include <QSettings>
#include <QWebChannel>
#include <QWebEngineSettings>
#include <QWebEngineView>

#include "backend.h"
#include "cli.h"
#include "theme.h"
#include "translator.h"

// The web UI has access to task actions and view preferences only. No file
// paths, network endpoints or script evaluation are exposed to the page.
class Board : public QObject {
    Q_OBJECT
public:
    Board() {
        connect(&backend, &Backend::changed, this, &Board::changed);
        connect(&translator, &Translator::changed, this, &Board::changed);
        connect(&theme, &Theme::changed, this, &Board::changed);
        connect(qApp, &QApplication::applicationStateChanged, this, [this](Qt::ApplicationState state) {
            if (state == Qt::ApplicationActive)
                backend.refresh();
        });
        qApp->installTranslator(&translator);
    }

    Q_INVOKABLE QVariantMap snapshot() const {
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

    Q_INVOKABLE void save(const QString &schemeName, bool explain, double ratio, double vertical) {
        QSettings settings;
        settings.setValue("schemeName", schemeName);
        settings.setValue("explain", explain);
        settings.setValue("ratio", ratio);
        settings.setValue("vertical", vertical);
    }

    Q_INVOKABLE bool act(const QString &id, int revision, const QString &action) {
        const auto rows = backend.tasks();
        for (const auto &entry : rows) {
            const auto row = entry.toMap();
            if (row["id"] == id && row["revision"].toInt() == revision)
                return backend.act(id, action);
        }
        emit changed();
        return false;
    }

    Q_INVOKABLE void quit() { QCoreApplication::quit(); }

signals:
    void changed();

private:
    Translator translator;
    Backend backend;
    Theme theme;
};

// The same offscreen launcher used for other Omarchy apps can exercise
// the real keyboard bindings and capture the rendered desktop window.
static void capture(QWebEngineView &view, const QString &path) {
    const auto size = qEnvironmentVariable("OMARCHY_LOOK_SIZE").split('x');
    if (size.size() == 2)
        view.resize(size[0].toInt(), size[1].toInt());
    const auto keys = qEnvironmentVariable("OMARCHY_LOOK_KEYS").split(' ', Qt::SkipEmptyParts);
    for (int i = 0; i < keys.size(); ++i) {
        QTimer::singleShot(800 + i * 300, &view, [key = keys[i], &view] {
            const QKeySequence sequence(key);
            if (sequence.isEmpty() || !view.focusProxy())
                return;
            for (auto type : {QEvent::KeyPress, QEvent::KeyRelease}) {
                const auto combo = sequence[0];
                QKeyEvent event(type, combo.key(), combo.keyboardModifiers(), QKeySequence(combo.key()).toString());
                QApplication::sendEvent(view.focusProxy(), &event);
            }
        });
    }
    const int delay = qEnvironmentVariableIsSet("OMARCHY_LOOK_DELAY_MS")
                          ? qEnvironmentVariableIntValue("OMARCHY_LOOK_DELAY_MS") : 1500;
    QTimer::singleShot(800 + 300 * keys.size() + delay, &view, [&view, path] {
        QCoreApplication::exit(view.grab().save(path) ? 0 : 1);
    });
}

int main(int argc, char *argv[]) {
    if (argc > 1 && QByteArray(argv[1]) != "open") {
        QCoreApplication cli(argc, argv);
        cli.setApplicationName("daybook");
        return runCli(cli.arguments().mid(1));
    }

    QApplication app(argc, argv);
    app.setApplicationName("daybook");
    app.setOrganizationName("Daybook");
    app.setDesktopFileName("daybook");
    app.setWindowIcon(QIcon::fromTheme("daybook", QIcon(":/daybook.svg")));

    Board board;
    QWebChannel channel;
    channel.registerObject("board", &board);
    QWebEngineView view;
    view.setWindowTitle("Daybook");
    view.setMinimumSize(480, 470);
    view.resize(1280, 800);
    view.setContextMenuPolicy(Qt::NoContextMenu);
    auto *page = view.page();
    page->setBackgroundColor(QColor("#101221"));
    page->setWebChannel(&channel);
    page->settings()->setAttribute(QWebEngineSettings::LocalContentCanAccessFileUrls, false);
    page->settings()->setAttribute(QWebEngineSettings::LocalContentCanAccessRemoteUrls, false);
    page->settings()->setAttribute(QWebEngineSettings::JavascriptCanOpenWindows, false);
    page->settings()->setAttribute(QWebEngineSettings::NavigateOnDropEnabled, false);

    // A complete TypeScript and CSS bundle is published by atomic rename.
    // Watch its directory so replacing the file never breaks a later update.
    const auto dir = QDir::cleanPath(app.applicationDirPath() + "/../lib/daybook");
    QFileSystemWatcher releases;
    QByteArray current;
    const auto update = [&] {
        QFile file(dir + "/daybook.js");
        if (!file.open(QIODevice::ReadOnly)) {
            qWarning("Cannot read the Daybook interface.");
            return;
        }
        const auto next = file.readAll();
        if (!next.isEmpty() && next != current) {
            page->runJavaScript(QString::fromUtf8(next));
            current = next;
        }
    };
    QObject::connect(page, &QWebEnginePage::loadFinished, &view, [&](bool ok) {
        if (!ok)
            return;
        current.clear();
        if (releases.directories().isEmpty())
            releases.addPath(dir);
        update();
    });
    QObject::connect(&releases, &QFileSystemWatcher::directoryChanged, &view, update);
    view.load(QUrl("qrc:/index.html"));
    if (const QString shot = qEnvironmentVariable("OMARCHY_LOOK_SCREENSHOT"); !shot.isEmpty())
        capture(view, shot);
    view.show();
    return app.exec();
}

#include "main.moc"
