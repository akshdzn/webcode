import type { KernelSession } from './kernel';

export const PROJECTS_ROOT = '/home/user/projects';
export const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024; // 2 MiB

export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  size: number;
}

export interface ReadFileResult {
  content: string;
  size: number;
  binary: boolean;
  tooLarge: boolean;
}

const decoder = new TextDecoder('utf-8', { fatal: false });

export function normalizePath(p: string): string {
  const cleaned = p.replace(/\/+/g, '/');
  if (cleaned === '' || cleaned === '/') return '/';
  const parts = cleaned.split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      out.pop();
    } else {
      out.push(part);
    }
  }
  return '/' + out.join('/');
}

export function joinPath(base: string, name: string): string {
  return normalizePath(`${base}/${name}`);
}

export function parentDir(p: string): string {
  const norm = normalizePath(p);
  if (norm === '/') return '/';
  const idx = norm.lastIndexOf('/');
  return idx <= 0 ? '/' : norm.slice(0, idx);
}

export function baseName(p: string): string {
  const norm = normalizePath(p);
  if (norm === '/') return '/';
  const idx = norm.lastIndexOf('/');
  return norm.slice(idx + 1);
}

export function relativeTo(root: string, target: string): string {
  const r = normalizePath(root);
  const t = normalizePath(target);
  if (t === r) return '';
  const prefix = r === '/' ? '/' : r + '/';
  if (t.startsWith(prefix)) return t.slice(prefix.length);
  return t;
}

export function validateEntryName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Name cannot be empty';
  if (trimmed === '.' || trimmed === '..') return 'Invalid name';
  if (trimmed.includes('/') || trimmed.includes('\0')) {
    return 'Name cannot contain "/" or null characters';
  }
  return null;
}

async function execUtf8(
  session: KernelSession,
  file: string,
  args: readonly string[],
  input?: string
): Promise<{ stdout: string; stderr: string; exitCode: number | null }> {
  const res = await session.exec(file, args, { encoding: 'utf8', input });
  return {
    stdout: typeof res.stdout === 'string' ? res.stdout : decoder.decode(res.stdout),
    stderr: typeof res.stderr === 'string' ? res.stderr : decoder.decode(res.stderr),
    exitCode: res.exitCode,
  };
}

export async function listDir(session: KernelSession, dirPath: string): Promise<FsEntry[]> {
  const target = normalizePath(dirPath);
  // Print type, size, symlink-is-dir flag, and name separated by tabs.
  const script = [
    'dir="$1"',
    'if [ ! -d "$dir" ]; then echo "Not a directory: $dir" >&2; exit 2; fi',
    'find "$dir" -maxdepth 1 -mindepth 1 -printf "%y\\t%s\\t%f\\n" | while IFS="$(printf "\\t")" read -r t sz name; do',
    '  is_dir=0',
    '  is_link=0',
    '  if [ "$t" = "d" ]; then',
    '    is_dir=1',
    '  elif [ "$t" = "l" ]; then',
    '    is_link=1',
    '    if [ -d "$dir/$name" ]; then is_dir=1; fi',
    '  fi',
    '  printf "%s\\t%s\\t%s\\t%s\\n" "$is_dir" "$is_link" "$sz" "$name"',
    'done',
  ].join('\n');

  const res = await execUtf8(session, '/bin/sh', ['-c', script, '_', target]);
  if (res.exitCode !== 0) {
    throw new Error(res.stderr.trim() || `Failed to list ${target}`);
  }

  const entries: FsEntry[] = [];
  for (const line of res.stdout.split('\n')) {
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length < 4) continue;
    const isDir = parts[0] === '1';
    const isSymlink = parts[1] === '1';
    const size = Number(parts[2]) || 0;
    const name = parts.slice(3).join('\t');
    if (!name) continue;
    entries.push({
      name,
      path: joinPath(target, name),
      isDir,
      isSymlink,
      size,
    });
  }

  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return entries;
}

export async function readFile(session: KernelSession, filePath: string): Promise<ReadFileResult> {
  const target = normalizePath(filePath);
  const statRes = await execUtf8(session, '/bin/sh', [
    '-c',
    'stat -c "%s" -- "$1"',
    '_',
    target,
  ]);
  if (statRes.exitCode !== 0) {
    throw new Error(statRes.stderr.trim() || `Failed to stat ${target}`);
  }

  const size = Number(statRes.stdout.trim()) || 0;
  if (size > MAX_TEXT_FILE_BYTES) {
    return { content: '', size, binary: false, tooLarge: true };
  }

  const res = await session.exec('/bin/cat', ['--', target], {
    encoding: 'buffer',
    maxBuffer: MAX_TEXT_FILE_BYTES + 1024,
  });

  if (res.exitCode !== 0) {
    const errText =
      typeof res.stderr === 'string' ? res.stderr : decoder.decode(res.stderr);
    throw new Error(errText.trim() || `Failed to read ${target}`);
  }

  const bytes =
    typeof res.stdout === 'string' ? new TextEncoder().encode(res.stdout) : res.stdout;

  // Simple binary detection: check for NUL byte in the first 8 KiB.
  const probeLen = Math.min(bytes.length, 8192);
  for (let i = 0; i < probeLen; i++) {
    if (bytes[i] === 0) {
      return { content: '', size: bytes.length, binary: true, tooLarge: false };
    }
  }

  return {
    content: decoder.decode(bytes),
    size: bytes.length,
    binary: false,
    tooLarge: false,
  };
}

export async function writeFile(
  session: KernelSession,
  filePath: string,
  content: string
): Promise<void> {
  const target = normalizePath(filePath);
  const res = await execUtf8(
    session,
    '/bin/sh',
    ['-c', 'cat > "$1"', '_', target],
    content
  );
  if (res.exitCode !== 0) {
    throw new Error(res.stderr.trim() || `Failed to write ${target}`);
  }
}

export async function createFile(session: KernelSession, filePath: string): Promise<void> {
  const target = normalizePath(filePath);
  const res = await execUtf8(session, '/bin/sh', [
    '-c',
    'if [ -e "$1" ]; then echo "Already exists: $1" >&2; exit 1; fi; mkdir -p -- "$(dirname "$1")" && : > "$1"',
    '_',
    target,
  ]);
  if (res.exitCode !== 0) {
    throw new Error(res.stderr.trim() || `Failed to create file ${target}`);
  }
}

export async function createDir(session: KernelSession, dirPath: string): Promise<void> {
  const target = normalizePath(dirPath);
  const res = await execUtf8(session, '/bin/mkdir', ['-p', '--', target]);
  if (res.exitCode !== 0) {
    throw new Error(res.stderr.trim() || `Failed to create folder ${target}`);
  }
}

export async function renameEntry(
  session: KernelSession,
  oldPath: string,
  newPath: string
): Promise<void> {
  const src = normalizePath(oldPath);
  const dst = normalizePath(newPath);
  if (src === dst) return;
  const res = await execUtf8(session, '/bin/mv', ['--', src, dst]);
  if (res.exitCode !== 0) {
    throw new Error(res.stderr.trim() || `Failed to rename ${src}`);
  }
}

export async function moveEntry(
  session: KernelSession,
  oldPath: string,
  targetDir: string
): Promise<string> {
  const src = normalizePath(oldPath);
  const dir = normalizePath(targetDir);
  if (src === dir) return src;
  if (dir.startsWith(src + '/')) {
    throw new Error('Cannot move a folder into itself');
  }
  const dst = joinPath(dir, baseName(src));
  if (src === dst) return src;
  const res = await execUtf8(session, '/bin/sh', [
    '-c',
    'if [ -e "$2" ] || [ -L "$2" ]; then echo "An item with that name already exists in the destination" >&2; exit 1; fi; mkdir -p -- "$3" && mv -- "$1" "$2"',
    '_',
    src,
    dst,
    dir,
  ]);
  if (res.exitCode !== 0) {
    throw new Error(res.stderr.trim() || `Failed to move ${src}`);
  }
  return dst;
}

export async function deleteEntry(session: KernelSession, targetPath: string): Promise<void> {
  const target = normalizePath(targetPath);
  if (target === '/' || target === '/root' || target === '/home' || target === '/home/user') {
    throw new Error(`Refusing to delete protected path: ${target}`);
  }
  const res = await execUtf8(session, '/bin/rm', ['-rf', '--', target]);
  if (res.exitCode !== 0) {
    throw new Error(res.stderr.trim() || `Failed to delete ${target}`);
  }
}

// --- Projects (/root/projects) ---

export async function ensureProjectsDir(session: KernelSession): Promise<void> {
  await createDir(session, PROJECTS_ROOT);
}

export async function listProjects(session: KernelSession): Promise<FsEntry[]> {
  await ensureProjectsDir(session);
  const entries = await listDir(session, PROJECTS_ROOT);
  return entries.filter((e) => e.isDir);
}

export async function createProject(session: KernelSession, name: string): Promise<FsEntry> {
  const trimmed = name.trim();
  const err = validateEntryName(trimmed);
  if (err) throw new Error(err);

  await ensureProjectsDir(session);
  const projectPath = joinPath(PROJECTS_ROOT, trimmed);
  const res = await execUtf8(session, '/bin/sh', [
    '-c',
    'if [ -e "$1" ]; then echo "Project already exists: $2" >&2; exit 1; fi; mkdir -p -- "$1"',
    '_',
    projectPath,
    trimmed,
  ]);
  if (res.exitCode !== 0) {
    throw new Error(res.stderr.trim() || `Failed to create project ${trimmed}`);
  }

  return {
    name: trimmed,
    path: projectPath,
    isDir: true,
    isSymlink: false,
    size: 0,
  };
}

export async function deleteProject(session: KernelSession, name: string): Promise<void> {
  const trimmed = name.trim();
  const err = validateEntryName(trimmed);
  if (err) throw new Error(err);
  const projectPath = joinPath(PROJECTS_ROOT, trimmed);
  await deleteEntry(session, projectPath);
}
