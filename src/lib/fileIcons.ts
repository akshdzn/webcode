/**
 * Maps a filename or path to a Devicon CSS class name (e.g. `devicon-typescript-plain colored`).
 * Returns `null` when no matching Devicon exists so callers can render a generic file icon.
 */
export function getFileDevicon(filePathOrName: string): string | null {
  const name = (filePathOrName.split('/').pop() ?? '').toLowerCase();
  if (!name) return null;

  // Exact filenames
  if (name === 'dockerfile' || name.startsWith('dockerfile.')) {
    return 'devicon-docker-plain colored';
  }
  if (name === 'docker-compose.yml' || name === 'docker-compose.yaml' || name === 'compose.yml' || name === 'compose.yaml') {
    return 'devicon-docker-plain colored';
  }
  if (name === '.gitignore' || name === '.gitattributes' || name === '.gitmodules') {
    return 'devicon-git-plain colored';
  }
  if (name === 'package.json' || name === 'package-lock.json') {
    return 'devicon-npm-original-wordmark colored';
  }
  if (name === 'tsconfig.json' || name.startsWith('tsconfig.')) {
    return 'devicon-typescript-plain colored';
  }
  if (name === 'vite.config.ts' || name === 'vite.config.js' || name === 'vite.config.mjs') {
    return 'devicon-vitejs-plain colored';
  }
  if (name === 'cmakelists.txt') {
    return 'devicon-cmake-plain colored';
  }
  if (name === 'nginx.conf') {
    return 'devicon-nginx-original colored';
  }
  if (name === '.bashrc' || name === '.bash_profile' || name === '.zshrc' || name === '.profile') {
    return 'devicon-bash-plain';
  }
  if (name === '.eslintrc' || name.startsWith('.eslintrc.') || name.startsWith('eslint.config.')) {
    return 'devicon-eslint-plain colored';
  }
  if (name === 'tailwind.config.js' || name === 'tailwind.config.ts' || name === 'tailwind.config.cjs') {
    return 'devicon-tailwindcss-original colored';
  }
  if (name === 'postcss.config.js' || name === 'postcss.config.ts' || name === 'postcss.config.cjs') {
    return 'devicon-postcss-plain colored';
  }
  if (name === 'makefile') {
    return 'devicon-bash-plain';
  }

  const extIdx = name.lastIndexOf('.');
  if (extIdx === -1) return null;
  const ext = name.slice(extIdx + 1);

  switch (ext) {
    case 'ts':
    case 'mts':
    case 'cts':
      return 'devicon-typescript-plain colored';
    case 'tsx':
      return 'devicon-react-original colored';
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'devicon-javascript-plain colored';
    case 'jsx':
      return 'devicon-react-original colored';
    case 'svelte':
      return 'devicon-svelte-plain colored';
    case 'vue':
      return 'devicon-vuejs-plain colored';
    case 'html':
    case 'htm':
      return 'devicon-html5-plain colored';
    case 'css':
      return 'devicon-css3-plain colored';
    case 'scss':
    case 'sass':
      return 'devicon-sass-original colored';
    case 'json':
    case 'jsonc':
      return 'devicon-json-plain';
    case 'yaml':
    case 'yml':
      return 'devicon-yaml-plain';
    case 'toml':
      return 'devicon-toml-plain';
    case 'xml':
    case 'svg':
      return 'devicon-xml-plain';
    case 'md':
    case 'markdown':
    case 'mdx':
      return 'devicon-markdown-original';
    case 'py':
    case 'pyi':
    case 'pyw':
      return 'devicon-python-plain colored';
    case 'rs':
      return 'devicon-rust-original';
    case 'go':
      return 'devicon-go-original-wordmark colored';
    case 'c':
    case 'h':
      return 'devicon-c-plain colored';
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
    case 'hh':
      return 'devicon-cplusplus-plain colored';
    case 'cs':
      return 'devicon-csharp-plain colored';
    case 'java':
      return 'devicon-java-plain colored';
    case 'kt':
    case 'kts':
      return 'devicon-kotlin-plain colored';
    case 'swift':
      return 'devicon-swift-plain colored';
    case 'rb':
      return 'devicon-ruby-plain colored';
    case 'php':
      return 'devicon-php-plain colored';
    case 'lua':
      return 'devicon-lua-plain colored';
    case 'dart':
      return 'devicon-dart-plain colored';
    case 'ex':
    case 'exs':
      return 'devicon-elixir-plain colored';
    case 'erl':
    case 'hrl':
      return 'devicon-erlang-plain colored';
    case 'hs':
      return 'devicon-haskell-plain colored';
    case 'ml':
    case 'mli':
      return 'devicon-ocaml-plain colored';
    case 'clj':
    case 'cljs':
    case 'cljc':
      return 'devicon-clojure-plain colored';
    case 'scala':
      return 'devicon-scala-plain colored';
    case 'pl':
    case 'pm':
      return 'devicon-perl-plain colored';
    case 'r':
      return 'devicon-r-plain colored';
    case 'zig':
      return 'devicon-zig-original colored';
    case 'sh':
    case 'bash':
    case 'zsh':
      return 'devicon-bash-plain';
    case 'sql':
      return 'devicon-postgresql-plain colored';
    case 'graphql':
    case 'gql':
      return 'devicon-graphql-plain colored';
    case 'prisma':
      return 'devicon-prisma-original';
    case 'tf':
    case 'tfvars':
      return 'devicon-terraform-plain colored';
    case 'tex':
      return 'devicon-latex-original';
    case 'vim':
      return 'devicon-vim-plain colored';
    default:
      return null;
  }
}
