import type * as Monaco from 'monaco-editor';

interface SnippetSpec {
  label: string;
  insertText: string;
  detail: string;
  documentation?: string;
}

interface LanguageSpec {
  keywords: readonly string[];
  types: readonly string[];
  builtins: readonly string[];
  snippets: readonly SnippetSpec[];
  triggerCharacters?: readonly string[];
}

const C_SPEC: LanguageSpec = {
  keywords: [
    'auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double',
    'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline', 'int', 'long',
    'register', 'restrict', 'return', 'short', 'signed', 'sizeof', 'static', 'struct',
    'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile', 'while',
    '#include', '#define', '#ifdef', '#ifndef', '#endif', '#pragma', '#else', '#elif',
  ],
  types: [
    'size_t', 'ssize_t', 'ptrdiff_t', 'int8_t', 'int16_t', 'int32_t', 'int64_t',
    'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'bool', 'FILE', 'NULL', 'true', 'false',
  ],
  builtins: [
    'printf', 'fprintf', 'sprintf', 'snprintf', 'scanf', 'fscanf', 'sscanf',
    'puts', 'putchar', 'getchar', 'fgets', 'fputs', 'fopen', 'fclose', 'fread', 'fwrite',
    'fseek', 'ftell', 'rewind', 'feof', 'ferror', 'perror', 'stdin', 'stdout', 'stderr',
    'malloc', 'calloc', 'realloc', 'free', 'exit', 'abort', 'atoi', 'atof', 'atol',
    'strtol', 'strtod', 'abs', 'labs', 'qsort', 'bsearch', 'rand', 'srand',
    'strlen', 'strcpy', 'strncpy', 'strcat', 'strncat', 'strcmp', 'strncmp',
    'strchr', 'strrchr', 'strstr', 'strtok', 'memcpy', 'memmove', 'memset', 'memcmp',
    'sqrt', 'pow', 'fabs', 'ceil', 'floor', 'round', 'sin', 'cos', 'tan', 'log', 'exp',
    'assert', 'EXIT_SUCCESS', 'EXIT_FAILURE', 'EOF',
  ],
  triggerCharacters: ['#', '.', '>'],
  snippets: [
    {
      label: 'main',
      detail: 'C main function',
      insertText: 'int main(int argc, char *argv[]) {\n\t${1}\n\treturn 0;\n}',
    },
    {
      label: 'inc',
      detail: '#include <...>',
      insertText: '#include <${1:stdio.h}>',
    },
    {
      label: 'printf',
      detail: 'printf formatted output',
      insertText: 'printf("${1:%s}\\n", ${2});',
    },
    {
      label: 'scanf',
      detail: 'scanf formatted input',
      insertText: 'scanf("${1:%d}", &${2});',
    },
    {
      label: 'for',
      detail: 'for loop',
      insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${3}\n}',
    },
    {
      label: 'while',
      detail: 'while loop',
      insertText: 'while (${1:condition}) {\n\t${2}\n}',
    },
    {
      label: 'if',
      detail: 'if statement',
      insertText: 'if (${1:condition}) {\n\t${2}\n}',
    },
    {
      label: 'ifelse',
      detail: 'if / else statement',
      insertText: 'if (${1:condition}) {\n\t${2}\n} else {\n\t${3}\n}',
    },
    {
      label: 'struct',
      detail: 'struct definition',
      insertText: 'typedef struct {\n\t${2}\n} ${1:Name};',
    },
  ],
};

const CPP_SPEC: LanguageSpec = {
  keywords: [
    ...C_SPEC.keywords,
    'alignas', 'alignof', 'and', 'asm', 'catch', 'class', 'compl', 'concept', 'consteval',
    'constexpr', 'constinit', 'const_cast', 'co_await', 'co_return', 'co_yield',
    'decltype', 'delete', 'dynamic_cast', 'explicit', 'export', 'final', 'friend',
    'mutable', 'namespace', 'new', 'noexcept', 'nullptr', 'operator', 'override',
    'private', 'protected', 'public', 'reinterpret_cast', 'requires', 'static_assert',
    'static_cast', 'template', 'this', 'thread_local', 'throw', 'try', 'typeid',
    'typename', 'using', 'virtual',
  ],
  types: [
    ...C_SPEC.types,
    'std::string', 'std::string_view', 'std::vector', 'std::array', 'std::deque',
    'std::list', 'std::map', 'std::unordered_map', 'std::set', 'std::unordered_set',
    'std::pair', 'std::tuple', 'std::optional', 'std::variant', 'std::any',
    'std::unique_ptr', 'std::shared_ptr', 'std::weak_ptr', 'std::stack', 'std::queue',
    'std::priority_queue', 'std::function', 'std::exception', 'std::runtime_error',
    'string', 'vector', 'map', 'unordered_map', 'set', 'unordered_set', 'pair',
    'tuple', 'optional', 'unique_ptr', 'shared_ptr',
  ],
  builtins: [
    ...C_SPEC.builtins,
    'std::cout', 'std::cin', 'std::cerr', 'std::clog', 'std::endl', 'std::getline',
    'std::move', 'std::forward', 'std::swap', 'std::make_unique', 'std::make_shared',
    'std::sort', 'std::stable_sort', 'std::reverse', 'std::find', 'std::find_if',
    'std::count', 'std::count_if', 'std::accumulate', 'std::min', 'std::max',
    'std::min_element', 'std::max_element', 'std::binary_search', 'std::lower_bound',
    'std::upper_bound', 'std::to_string', 'std::stoi', 'std::stod', 'std::stoll',
    'cout', 'cin', 'cerr', 'endl', 'getline', 'sort', 'reverse', 'make_unique',
    'make_shared', 'push_back', 'emplace_back', 'pop_back', 'begin', 'end', 'size', 'empty',
  ],
  triggerCharacters: ['#', '.', ':', '>'],
  snippets: [
    {
      label: 'main',
      detail: 'C++ main function',
      insertText: 'int main() {\n\t${1}\n\treturn 0;\n}',
    },
    {
      label: 'inc',
      detail: '#include <...>',
      insertText: '#include <${1:iostream}>',
    },
    {
      label: 'cout',
      detail: 'std::cout line',
      insertText: 'std::cout << ${1} << \'\\n\';',
    },
    {
      label: 'cin',
      detail: 'std::cin input',
      insertText: 'std::cin >> ${1};',
    },
    {
      label: 'for',
      detail: 'for loop',
      insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ++${1:i}) {\n\t${3}\n}',
    },
    {
      label: 'forr',
      detail: 'range-based for loop',
      insertText: 'for (const auto& ${1:item} : ${2:container}) {\n\t${3}\n}',
    },
    {
      label: 'class',
      detail: 'class definition',
      insertText: 'class ${1:ClassName} {\npublic:\n\t${1:ClassName}() = default;\n\t${2}\n\nprivate:\n\t${3}\n};',
    },
    {
      label: 'struct',
      detail: 'struct definition',
      insertText: 'struct ${1:Name} {\n\t${2}\n};',
    },
    {
      label: 'try',
      detail: 'try / catch block',
      insertText: 'try {\n\t${1}\n} catch (const std::exception& ${2:e}) {\n\tstd::cerr << ${2:e}.what() << \'\\n\';\n}',
    },
  ],
};

const PYTHON_SPEC: LanguageSpec = {
  keywords: [
    'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class',
    'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from',
    'global', 'if', 'import', 'in', 'is', 'lambda', 'match', 'case', 'nonlocal', 'not',
    'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield',
  ],
  types: [
    'int', 'float', 'str', 'bool', 'bytes', 'list', 'tuple', 'dict', 'set', 'frozenset',
    'object', 'type', 'Exception', 'ValueError', 'TypeError', 'KeyError', 'IndexError',
    'FileNotFoundError', 'RuntimeError', 'StopIteration',
  ],
  builtins: [
    'print', 'input', 'len', 'range', 'enumerate', 'zip', 'map', 'filter', 'sorted',
    'reversed', 'sum', 'min', 'max', 'abs', 'round', 'pow', 'divmod', 'any', 'all',
    'open', 'isinstance', 'issubclass', 'hasattr', 'getattr', 'setattr', 'delattr',
    'dir', 'vars', 'id', 'hash', 'repr', 'chr', 'ord', 'bin', 'hex', 'oct', 'format',
    'iter', 'next', 'super', 'property', 'staticmethod', 'classmethod', 'callable',
    'os', 'sys', 'math', 'json', 're', 'random', 'time', 'datetime', 'pathlib',
    'collections', 'itertools', 'functools', 'typing', 'asyncio', 'subprocess', 'csv',
    'append', 'extend', 'insert', 'pop', 'remove', 'keys', 'values', 'items', 'get',
    'split', 'join', 'strip', 'replace', 'startswith', 'endswith', 'lower', 'upper',
  ],
  triggerCharacters: ['.'],
  snippets: [
    {
      label: 'def',
      detail: 'function definition',
      insertText: 'def ${1:name}(${2:args}):\n\t${3:pass}',
    },
    {
      label: 'adef',
      detail: 'async function definition',
      insertText: 'async def ${1:name}(${2:args}):\n\t${3:pass}',
    },
    {
      label: 'class',
      detail: 'class definition',
      insertText: 'class ${1:ClassName}:\n\tdef __init__(self${2:, args}):\n\t\t${3:pass}',
    },
    {
      label: 'ifmain',
      detail: 'if __name__ == "__main__"',
      insertText: 'if __name__ == "__main__":\n\t${1:main()}',
    },
    {
      label: 'for',
      detail: 'for loop',
      insertText: 'for ${1:item} in ${2:iterable}:\n\t${3:pass}',
    },
    {
      label: 'forr',
      detail: 'for i in range(...)',
      insertText: 'for ${1:i} in range(${2:n}):\n\t${3:pass}',
    },
    {
      label: 'try',
      detail: 'try / except block',
      insertText: 'try:\n\t${1:pass}\nexcept ${2:Exception} as ${3:e}:\n\t${4:print(e)}',
    },
    {
      label: 'with',
      detail: 'with open file',
      insertText: 'with open(${1:"file.txt"}, "${2:r}", encoding="utf-8") as ${3:f}:\n\t${4:content = f.read()}',
    },
    {
      label: 'lc',
      detail: 'list comprehension',
      insertText: '[${1:expr} for ${2:item} in ${3:iterable}]',
    },
  ],
};

const RUST_SPEC: LanguageSpec = {
  keywords: [
    'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else',
    'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match',
    'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static', 'struct',
    'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while',
  ],
  types: [
    'bool', 'char', 'str', 'i8', 'i16', 'i32', 'i64', 'i128', 'isize',
    'u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'f32', 'f64',
    'String', 'Vec', 'HashMap', 'HashSet', 'BTreeMap', 'BTreeSet', 'VecDeque',
    'Option', 'Result', 'Box', 'Rc', 'Arc', 'RefCell', 'Mutex', 'RwLock',
    'Path', 'PathBuf', 'Cow', 'Slice', 'Iterator', 'IntoIterator',
    'Clone', 'Copy', 'Debug', 'Default', 'Display', 'PartialEq', 'Eq', 'Ord', 'Hash',
    'From', 'Into', 'TryFrom', 'TryInto', 'Send', 'Sync',
  ],
  builtins: [
    'Some', 'None', 'Ok', 'Err', 'drop', 'std', 'io', 'fs', 'collections',
    'println!', 'print!', 'eprintln!', 'eprint!', 'format!', 'vec!', 'panic!',
    'assert!', 'assert_eq!', 'assert_ne!', 'debug_assert!', 'dbg!', 'matches!',
    'todo!', 'unimplemented!', 'unreachable!', 'include_str!', 'write!', 'writeln!',
    'unwrap', 'expect', 'unwrap_or', 'unwrap_or_else', 'unwrap_or_default',
    'map', 'and_then', 'or_else', 'filter', 'collect', 'iter', 'into_iter', 'iter_mut',
    'push', 'pop', 'len', 'is_empty', 'clone', 'to_string', 'to_owned', 'as_str', 'parse',
  ],
  triggerCharacters: ['.', ':', '!'],
  snippets: [
    {
      label: 'main',
      detail: 'Rust main function',
      insertText: 'fn main() {\n\t${1}\n}',
    },
    {
      label: 'fn',
      detail: 'function definition',
      insertText: 'fn ${1:name}(${2}) ${3:-> () }{\n\t${4}\n}',
    },
    {
      label: 'println',
      detail: 'println! macro',
      insertText: 'println!("${1:{}}", ${2});',
    },
    {
      label: 'struct',
      detail: 'struct with Debug derive',
      insertText: '#[derive(Debug, Clone)]\nstruct ${1:Name} {\n\t${2}\n}',
    },
    {
      label: 'enum',
      detail: 'enum definition',
      insertText: '#[derive(Debug, Clone)]\nenum ${1:Name} {\n\t${2}\n}',
    },
    {
      label: 'impl',
      detail: 'impl block',
      insertText: 'impl ${1:Name} {\n\t${2}\n}',
    },
    {
      label: 'match',
      detail: 'match expression',
      insertText: 'match ${1:expr} {\n\t${2:pattern} => ${3},\n\t_ => ${4},\n}',
    },
    {
      label: 'for',
      detail: 'for loop',
      insertText: 'for ${1:item} in ${2:iter} {\n\t${3}\n}',
    },
    {
      label: 'test',
      detail: 'unit test function',
      insertText: '#[test]\nfn ${1:it_works}() {\n\t${2:assert_eq!(2 + 2, 4);}\n}',
    },
  ],
};

const JS_SNIPPETS: readonly SnippetSpec[] = [
  {
    label: 'clg',
    detail: 'console.log(...)',
    insertText: 'console.log(${1});',
  },
  {
    label: 'afn',
    detail: 'async function',
    insertText: 'async function ${1:name}(${2}) {\n\t${3}\n}',
  },
  {
    label: 'forof',
    detail: 'for...of loop',
    insertText: 'for (const ${1:item} of ${2:items}) {\n\t${3}\n}',
  },
  {
    label: 'try',
    detail: 'try / catch block',
    insertText: 'try {\n\t${1}\n} catch (${2:err}) {\n\t${3:console.error(err);}\n}',
  },
  {
    label: 'req',
    detail: 'CommonJS require',
    insertText: "const ${1:mod} = require('${2:fs}');",
  },
  {
    label: 'imp',
    detail: 'ES module import',
    insertText: "import ${1:mod} from '${2:node:fs}';",
  },
];

function createProvider(
  monaco: typeof Monaco,
  spec: LanguageSpec
): Monaco.languages.CompletionItemProvider {
  return {
    triggerCharacters: spec.triggerCharacters ? [...spec.triggerCharacters] : undefined,
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range: Monaco.IRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const suggestions: Monaco.languages.CompletionItem[] = [];

      for (const s of spec.snippets) {
        suggestions.push({
          label: s.label,
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: s.insertText,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: s.detail,
          documentation: s.documentation,
          range,
          sortText: `0_${s.label}`,
        });
      }

      for (const kw of spec.keywords) {
        suggestions.push({
          label: kw,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: kw,
          range,
          sortText: `1_${kw}`,
        });
      }

      for (const t of spec.types) {
        suggestions.push({
          label: t,
          kind: monaco.languages.CompletionItemKind.TypeParameter,
          insertText: t,
          range,
          sortText: `2_${t}`,
        });
      }

      for (const b of spec.builtins) {
        suggestions.push({
          label: b,
          kind: monaco.languages.CompletionItemKind.Function,
          insertText: b,
          range,
          sortText: `3_${b}`,
        });
      }

      return { suggestions };
    },
  };
}

let registered = false;

export function registerLanguageCompletions(monaco: typeof Monaco) {
  if (registered) return;
  registered = true;

  // Improve built-in JS/TS language service defaults.
  monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
    target: monaco.languages.typescript.ScriptTarget.ESNext,
    module: monaco.languages.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    allowNonTsExtensions: true,
    allowJs: true,
    checkJs: false,
  });

  monaco.languages.registerCompletionItemProvider('c', createProvider(monaco, C_SPEC));
  monaco.languages.registerCompletionItemProvider('cpp', createProvider(monaco, CPP_SPEC));
  monaco.languages.registerCompletionItemProvider('python', createProvider(monaco, PYTHON_SPEC));
  monaco.languages.registerCompletionItemProvider('rust', createProvider(monaco, RUST_SPEC));

  // Add convenient snippets alongside Monaco's built-in JavaScript completions.
  monaco.languages.registerCompletionItemProvider('javascript', {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range: Monaco.IRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      return {
        suggestions: JS_SNIPPETS.map((s) => ({
          label: s.label,
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: s.insertText,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: s.detail,
          range,
        })),
      };
    },
  });
}
