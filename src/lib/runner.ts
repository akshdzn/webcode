import type { KernelSession } from '../kernel';
import { baseName, parentDir } from '../fs';

export type RunnerId = 'c' | 'cpp' | 'python' | 'rust' | 'node';

export interface RunnerSpec {
  id: RunnerId;
  label: string;
  binary: string;
  packages: readonly string[];
  extensions: readonly string[];
  compiled: boolean;
}

const RUNNERS: readonly RunnerSpec[] = [
  {
    id: 'c',
    label: 'C',
    binary: 'gcc',
    packages: ['gcc', 'libc6-dev'],
    extensions: ['c'],
    compiled: true,
  },
  {
    id: 'cpp',
    label: 'C++',
    binary: 'g++',
    packages: ['g++', 'libc6-dev'],
    extensions: ['cpp', 'cc', 'cxx'],
    compiled: true,
  },
  {
    id: 'python',
    label: 'Python',
    binary: 'python3',
    packages: ['python3'],
    extensions: ['py'],
    compiled: false,
  },
  {
    id: 'rust',
    label: 'Rust',
    binary: 'rustc',
    packages: ['rustc'],
    extensions: ['rs'],
    compiled: true,
  },
  {
    id: 'node',
    label: 'Node.js',
    binary: 'node',
    packages: ['nodejs'],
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

export async function checkBinaryInstalled(
  session: KernelSession,
  binary: string
): Promise<boolean> {
  const res = await session.exec(
    '/bin/sh',
    ['-c', 'command -v "$1" >/dev/null 2>&1', '_', binary],
    { encoding: 'utf8' }
  );
  return res.exitCode === 0;
}

export function buildInstallCommandPreview(spec: RunnerSpec): string {
  return `apt-get update && apt-get install -y ${spec.packages.join(' ')}`;
}

export function buildInstallCommand(spec: RunnerSpec): string {
  const pkgs = spec.packages.map(shellQuote).join(' ');
  const apt = `DEBIAN_FRONTEND=noninteractive apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y ${pkgs}`;
  const sudoApt = `sudo DEBIAN_FRONTEND=noninteractive apt-get update && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y ${pkgs}`;
  return `if [ "$(id -u)" -eq 0 ]; then ${apt}; else ${sudoApt}; fi`;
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

export function buildInstallAndRunCommand(spec: RunnerSpec, filePath: string): string {
  return `(${buildInstallCommand(spec)}) && (${buildRunCommand(spec, filePath)})`;
}
