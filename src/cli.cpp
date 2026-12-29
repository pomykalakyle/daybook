#include "cli.h"

#include "backend.h"

#include <QFile>
#include <QJsonDocument>
#include <QTextStream>

int runCli(const QStringList &args) {
    QStringList words = args;
    words.removeAll("--json");
    const QString command = words.value(0);
    if (words.size() == 1 && (command == "help" || command == "--help" || command == "-h")) {
        QTextStream(stdout) << R"(daybook list      Print ranked tasks as JSON
daybook apply     Apply a JSON array from stdin and print the updated list
daybook open      Open the desktop app

New tasks require id, title, next, source and three ratings, each with a distinct reason:
impact + reason             What is the likely practical consequence of skipping it?
urgency + urgencyReason     What happens if it waits? Reserve 5 for immediate harm from delay.
effort + effortReason       What active work does finishing it require?
Include the corresponding explanation whenever a rating changes.
Urgency 5 ranks first. Dates alone can raise urgency only as high as 4.
Base score = impact × urgency. Effort 1 doubles it and effort 2 adds 50%.
For equal scores, prefer lower effort, then earlier deadlines.
Use a lowercase slug for id and 1 to 5 for each rating. Optional fields:
goal, link, due and available (YYYY-MM-DD), repeatDays, status, event, eventSource and at.
Use the same goal name on related tasks (one nonblank line, up to 200 characters).
Completing a task keeps its goal. Set goal to null to remove the association.
For updates send id, current revision and changed fields only.
Use baseUrgency from list when inspecting the original urgency rating.
Set available to a future start date to schedule an open task. Scheduled tasks
have status later in JSON and become open on that date. The later status
requires available. Use waiting for an external blocker.
Set status to done or dismissed to close a task, or open to reopen it.
Completing a recurring task advances its dates. Reopen with status open to undo.
)";
        return 0;
    }
    if (words.size() != 1 || (command != "list" && command != "apply")) {
        QTextStream(stderr) << "Expected list or apply. See daybook help.\n";
        return 1;
    }
    Backend board;
    if (command == "apply") {
        QFile input;
        if (!input.open(stdin, QIODevice::ReadOnly)) {
            QTextStream(stderr) << "Could not read task updates from stdin.\n";
            return 1;
        }
        const auto doc = QJsonDocument::fromJson(input.readAll());
        if (!doc.isArray()) {
            QTextStream(stderr) << "Expected a JSON array of task updates.\n";
            return 1;
        }
        board.apply(doc.array());
    }
    if (!board.error().isEmpty()) {
        QTextStream(stderr) << board.error() << '\n';
        return 1;
    }
    const auto output = QJsonDocument(QJsonArray::fromVariantList(board.tasks())).toJson(QJsonDocument::Compact);
    QTextStream(stdout) << QString::fromUtf8(output) << '\n';
    return 0;
}
