'use strict';

const GLOBSTAR = Symbol('globstar');
const MAX_ALTERNATIVES = 128;
const MAX_PATTERN_LENGTH = 4096;

// Electron Builder uses comma alternatives in its default exclusion filters.
function expandAlternatives(pattern) {
  const pending = [pattern];
  const expanded = [];
  while (pending.length > 0) {
    const candidate = pending.pop();
    const group = /\{([^,{}]*,[^{}]*)\}/.exec(candidate);
    if (!group) {
      expanded.push(candidate);
      continue;
    }
    const choices = group[1].split(',');
    if (expanded.length + pending.length + choices.length > MAX_ALTERNATIVES) {
      throw new RangeError('Too many packaging glob alternatives');
    }
    const before = candidate.slice(0, group.index);
    const after = candidate.slice(group.index + group[0].length);
    choices.forEach((choice) => pending.push(before + choice + after));
  }
  return expanded.reverse();
}

function matchComponent(tokens, value) {
  const characters = Array.from(value);
  let characterIndex = 0;
  let tokenIndex = 0;
  let lastStar = -1;
  let starEnd = 0;
  while (characterIndex < characters.length) {
    const token = tokens[tokenIndex];
    if (token === '*') {
      lastStar = tokenIndex++;
      starEnd = characterIndex;
      continue;
    }
    const character = characters[characterIndex];
    if (token === '?' || token === character || token === `\\${character}`) {
      tokenIndex++;
      characterIndex++;
      continue;
    }
    if (lastStar === -1) return false;
    tokenIndex = lastStar + 1;
    characterIndex = ++starEnd;
  }
  return tokens.slice(tokenIndex).every((token) => token === '*');
}

function compileComponent(component, options) {
  if (component === '**' && !options.noglobstar) return GLOBSTAR;
  const tokens = component.match(/\\[\s\S]|[\s\S]/gu) ?? [];
  const hasWildcard = tokens.some((token) => token === '*' || token === '?');
  if (!hasWildcard && !options.nocase) return component.replace(/\\(.)/gs, '$1');
  const matchTokens = options.nocase ? tokens.map((token) => token.toLowerCase()) : tokens;
  const allowsDot = component.startsWith('.') || component.startsWith('\\.');

  // glob@7 enumerates directories using _glob and String#match on set entries.
  return {
    _glob: component,
    [Symbol.match](value) {
      if (!value || (hasWildcard && ['.', '..'].includes(value))) return null;
      if (!allowsDot && !options.dot && value.startsWith('.')) return null;
      const input = options.nocase ? value.toLowerCase() : value;
      return matchComponent(matchTokens, input) ? [value] : null;
    },
  };
}

function matchPath(components, parts, dot, partial) {
  // Compute suffix matches one component at a time. A globstar can skip itself
  // or consume one path part without expanding the pattern.
  const end = parts.length;
  const emptyPattern = new Uint8Array(end + 1);
  emptyPattern[end] = 1;
  if (parts.at(-1) === '') emptyPattern[end - 1] = 1;

  const matches = components.reduceRight((suffix, component) => {
    const row = new Uint8Array(end + 1);
    row[end] = Number(partial);
    for (let index = end - 1; index >= 0; index--) {
      const part = parts[index];
      if (component === GLOBSTAR) {
        const canConsume = part !== '.' && part !== '..' && (dot || !part.startsWith('.'));
        row[index] = suffix[index] || (canConsume && (suffix[index + 1] || row[index + 1]));
        continue;
      }
      const componentMatches = typeof component === 'string' ? component === part : part.match(component) !== null;
      row[index] = suffix[index + 1] && componentMatches;
    }
    return row;
  }, emptyPattern);
  return matches[0] === 1;
}

class Minimatch {
  constructor(pattern, options = {}) {
    if (pattern.length > MAX_PATTERN_LENGTH) throw new RangeError('Packaging glob is too long');

    this.options = options;
    this.windowsPaths = process.platform === 'win32' || options.windowsPathsNoEscape;
    const normalized = this.windowsPaths ? pattern.replaceAll('\\', '/') : pattern;
    const prefix = options.nonegate ? '' : normalized.match(/^!+/)?.[0] ?? '';
    const body = normalized.slice(prefix.length);
    this.negate = prefix.length % 2 === 1;
    this.comment = !options.nocomment && normalized.startsWith('#');
    this.empty = pattern === '';
    this.globSet = options.nobrace ? [body] : expandAlternatives(body);
    this.set = this.globSet.map((entry) => entry.split(/\/+/).map((part) => compileComponent(part, options)));
  }

  match(value, partial = this.options.partial ?? false) {
    if (this.comment) return false;
    if (this.empty) return value === '';

    const file = this.windowsPaths ? value.replaceAll('\\', '/') : value;
    if (partial && file === '/') return true;
    const parts = file.split(/\/+/);
    const basename = parts.findLast(Boolean) ?? '';
    const matches = this.set.some((components) => {
      const candidates = this.options.matchBase && components.length === 1 ? [basename] : parts;
      return matchPath(components, candidates, this.options.dot, partial);
    });
    return matches !== this.negate;
  }
}

function minimatch(value, pattern, options) {
  return new Minimatch(pattern, options).match(value);
}

function match(values, pattern, options) {
  const matcher = new Minimatch(pattern, options);
  const matches = values.filter((value) => matcher.match(value));
  return matches.length === 0 && options?.nonull ? [pattern] : matches;
}

module.exports = minimatch;
module.exports.minimatch = minimatch;
module.exports.Minimatch = Minimatch;
module.exports.GLOBSTAR = GLOBSTAR;
module.exports.match = match;
