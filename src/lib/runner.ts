import { baseName, parentDir } from '../fs';

export type RunnerId = 'c' | 'cpp' | 'python' | 'rust' | 'node';

export interface RunnerSpec {
  id: RunnerId;
  label: string;
  binary: string;
  extensions: readonly string[];
  compiled: boolean;
}

const RUNNERS: readonly RunnerSpec[] = [
  {
    id: 'c',
    label: 'C',
    binary: 'gcc',
    extensions: ['c'],
    compiled: true,
  },
  {
    id: 'cpp',
    label: 'C++',
    binary: 'g++',
    extensions: ['cpp', 'cc', 'cxx'],
    compiled: true,
  },
  {
    id: 'python',
    label: 'Python',
    binary: 'python3',
    extensions: ['py'],
    compiled: false,
  },
  {
    id: 'rust',
    label: 'Rust',
    binary: 'rustc',
    extensions: ['rs'],
    compiled: true,
  },
  {
    id: 'node',
    label: 'Node.js',
    binary: 'node',
    extensions: ['js', 'mjs', 'cjs'],
    compiled: false,
  },
];

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function getRunnerForPath(filePath: string): RunnerSpec | null {
  const name = baseName(filePath).toLowerCase();
  const dot = name.lastIndexOf('.');
  if (dot === -1 || dot === name.length - 1) return null;
  const ext = name.slice(dot + 1);
  return RUNNERS.find((r) => r.extensions.includes(ext)) ?? null;
}

function fileStem(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return fileName || 'a.out';
  return fileName.slice(0, dot);
}

export function buildRunCommand(spec: RunnerSpec, filePath: string): string {
  const dir = parentDir(filePath);
  const name = baseName(filePath);
  const quotedDir = shellQuote(dir);
  const quotedFile = shellQuote(`./${name}`);

  if (!spec.compiled) {
    return `cd -- ${quotedDir} && ${spec.binary} ${quotedFile}`;
  }

  const outRel = `./${fileStem(name)}`;
  const quotedOut = shellQuote(outRel);
  return `cd -- ${quotedDir} && ${spec.binary} ${quotedFile} -o ${quotedOut} && ${quotedOut}`;
}
