import * as vscode from "vscode";
import { collectKnownIssueRowSpans } from "./knownIssueRows";
import { collectTableHeaderTokenSpans } from "./tableHeaderTokens";
import type { AbsoluteSpan, SupportedLanguage } from "./tableHeaderTokens";

type TableDecoration = {
  type: vscode.TextEditorDecorationType;
  collectSpans: (text: string, languageId: SupportedLanguage) => AbsoluteSpan[];
};

const tableDecorations: TableDecoration[] = [
  {
    type: vscode.window.createTextEditorDecorationType({ fontWeight: "bold" }),
    collectSpans: collectTableHeaderTokenSpans
  },
  {
    type: vscode.window.createTextEditorDecorationType({
      borderWidth: "0 0 1px 0",
      borderStyle: "dashed",
      borderColor: new vscode.ThemeColor("tabletest.knownIssueRow"),
      overviewRulerColor: new vscode.ThemeColor("tabletest.knownIssueRow"),
      overviewRulerLane: vscode.OverviewRulerLane.Right
    }),
    collectSpans: collectKnownIssueRowSpans
  }
];

export function registerTableDecorations(context: vscode.ExtensionContext) {
  const refreshVisibleEditors = () => {
    for (const editor of vscode.window.visibleTextEditors) {
      refreshEditor(editor);
    }
  };

  const refreshEditor = (editor: vscode.TextEditor) => {
    for (const decoration of tableDecorations) {
      editor.setDecorations(decoration.type, decorationRanges(editor.document, decoration));
    }
  };

  context.subscriptions.push(
    ...tableDecorations.map((decoration) => decoration.type),
    vscode.window.onDidChangeVisibleTextEditors(refreshVisibleEditors),
    vscode.workspace.onDidChangeTextDocument((event) => {
      for (const editor of vscode.window.visibleTextEditors) {
        if (editor.document.uri.toString() === event.document.uri.toString()) {
          refreshEditor(editor);
        }
      }
    })
  );

  refreshVisibleEditors();
}

function decorationRanges(document: vscode.TextDocument, decoration: TableDecoration): vscode.Range[] {
  const languageId = document.languageId;
  if (languageId !== "tabletest" && languageId !== "java" && languageId !== "kotlin") {
    return [];
  }

  return decoration
    .collectSpans(document.getText(), languageId)
    .map((span) => new vscode.Range(document.positionAt(span.start), document.positionAt(span.end)));
}
