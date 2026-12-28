import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import { registerLanguageCompletions } from './completions';

let initialized = false;

export const THEME_NAME = 'webcode-dark';

export function ensureMonacoSetup() {
  if (initialized) return;
  initialized = true;

  (self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
    getWorker(_moduleId: string, label: string) {
      if (label === 'json') return new jsonWorker();
      if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
      if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker();
      if (label === 'typescript' || label === 'javascript') return new tsWorker();
      return new editorWorker();
    },
  };

  monaco.editor.defineTheme(THEME_NAME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: '', foreground: 'e6edf3', background: '161616' },
      { token: 'comment', foreground: '737373', fontStyle: 'italic' },
    ],
    colors: {
      'editor.background': '#161616',
      'editor.foreground': '#e6edf3',
      'editor.lineHighlightBackground': '#ffffff0a',
      'editor.selectionBackground': '#ffffff24',
      'editorCursor.foreground': '#ffffff',
      'editorLineNumber.foreground': '#525252',
      'editorLineNumber.activeForeground': '#ffffff',
      'editorWidget.background': '#1e1e1e',
      'editorWidget.border': '#ffffff14',
      'editorIndentGuide.background1': '#ffffff0f',
      'editorIndentGuide.activeBackground1': '#ffffff26',
      'scrollbarSlider.background': '#ffffff1f',
      'scrollbarSlider.hoverBackground': '#ffffff33',
    },
  });

  registerLanguageCompletions(monaco);
}

export function languageFromPath(filePath: string): string {
  const name = filePath.split('/').pop()?.toLowerCase() ?? '';

  if (name === 'dockerfile') return 'dockerfile';
  if (name === 'makefile') return 'shell';
  if (name.endsWith('.bashrc') || name.endsWith('.zshrc') || name.endsWith('.profile')) {
    return 'shell';
  }

  const extIdx = name.lastIndexOf('.');
  if (extIdx === -1) return 'plaintext';
  const ext = name.slice(extIdx + 1);

  switch (ext) {
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return 'javascript';
    case 'ts':
    case 'mts':
    case 'cts':
    case 'tsx':
      return 'typescript';
    case 'json':
    case 'jsonc':
      return 'json';
    case 'html':
    case 'htm':
    case 'svelte':
      return 'html';
    case 'css':
      return 'css';
    case 'scss':
      return 'scss';
    case 'less':
      return 'less';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'py':
    case 'pyi':
      return 'python';
    case 'sh':
    case 'bash':
    case 'zsh':
      return 'shell';
    case 'c':
    case 'h':
      return 'c';
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
    case 'hh':
      return 'cpp';
    case 'rs':
      return 'rust';
    case 'go':
      return 'go';
    case 'java':
      return 'java';
    case 'php':
      return 'php';
    case 'rb':
      return 'ruby';
    case 'sql':
      return 'sql';
    case 'xml':
    case 'svg':
      return 'xml';
    case 'yaml':
    case 'yml':
      return 'yaml';
    case 'toml':
    case 'ini':
    case 'conf':
    case 'cfg':
      return 'ini';
    default:
      return 'plaintext';
  }
}

export { monaco };
