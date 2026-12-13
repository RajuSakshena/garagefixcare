import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const appPath = path.join(root, 'src', 'App.tsx');
const sitemapPath = path.join(root, 'public', 'sitemap.xml');

if (!fs.existsSync(appPath) || !fs.existsSync(sitemapPath)) {
  console.error('SEO validation could not start: required files are missing.');
  process.exit(1);
}

const app = fs.readFileSync(appPath, 'utf8');
const sitemap = fs.readFileSync(sitemapPath, 'utf8');

// Escape special regex characters
function escapeRegex(value) {
  const special = '.^$*+?()[]{}|\\';

  return value
    .split('')
    .map((character) =>
      special.includes(character) ? '\\' + character : character
    )
    .join('');
}

// Extract routes from App.tsx
const routeMatches = [
  ...app.matchAll(
    /<Route\s+path="([^"]+)"\s+element=\{<\w+\s*\/>\}\s*\/>/g
  )
];

const routePatterns = routeMatches.map((match) => {
  const route = match[1];

  if (route === '/') {
    return new RegExp('^/?$');
  }

  const pattern = route
    .split('/')
    .map((part) =>
      part.startsWith(':') ? '[^/]+' : escapeRegex(part)
    )
    .join('/');

  return new RegExp('^' + pattern + '/?$');
});

// Extract URLs from sitemap
const sitemapRoutes = [
  ...sitemap.matchAll(
    /<loc>https:\/\/www\.garagefixcare\.in(\/[^<]*)?<\/loc>/g
  )
].map((match) => match[1] || '/');

const errors = [];
const seen = new Set();

// Extract HTML attributes
function getAttributes(tag) {
  const attributes = {};
  const regex = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

  let match;

  while ((match = regex.exec(tag)) !== null) {
    attributes[match[1].toLowerCase()] =
      match[2] !== undefined ? match[2] : match[3];
  }

  return attributes;
}

// Find HTML tags by attribute
function findTag(html, tagName, attribute, expectedValue) {
  const regex = new RegExp(
    '<' + tagName + '\\b[^>]*>',
    'gi'
  );

  const tags = html.match(regex) || [];

  return tags.find((tag) => {
    const attributes = getAttributes(tag);

    return (
      (attributes[attribute] || '').toLowerCase() ===
      expectedValue.toLowerCase()
    );
  });
}

// Extract title
function getTitle(html) {
  const match = html.match(
    /<title\b[^>]*>([\s\S]*?)<\/title>/i
  );

  return match
    ? match[1].replace(/<!--[\s\S]*?-->/g, '').trim()
    : undefined;
}

// Validate sitemap routes
for (const route of sitemapRoutes) {

  // Duplicate URL check
  if (seen.has(route)) {
    errors.push('Duplicate sitemap URL: ' + route);
  }

  seen.add(route);

  // Route matching
  if (!routePatterns.some((pattern) => pattern.test(route))) {
    errors.push(
      'Sitemap URL is not matched by an App route: ' + route
    );
    continue;
  }

  // Find prerendered HTML
  const outputPath = route === '/'
    ? path.join(root, 'dist', 'index.html')
    : path.join(
        root,
        'dist',
        route.replace(/^\/+/, ''),
        'index.html'
      );

  if (!fs.existsSync(outputPath)) {
    errors.push('Prerendered HTML missing: ' + route);
    continue;
  }

  const html = fs.readFileSync(outputPath, 'utf8');

  // Expected canonical
  const expectedCanonical =
    'https://www.garagefixcare.in' + route;

  // Extract canonical
  const canonicalTag = findTag(
    html,
    'link',
    'rel',
    'canonical'
  );

  const canonical = canonicalTag
    ? getAttributes(canonicalTag).href
    : undefined;

  // Extract title
  const title = getTitle(html);

  // Extract description
  const descriptionTag = findTag(
    html,
    'meta',
    'name',
    'description'
  );

  const description = descriptionTag
    ? getAttributes(descriptionTag).content
    : undefined;

  // Count H1
  const h1Count = [
    ...html.matchAll(/<h1\b[^>]*>/gi)
  ].length;

  // Canonical validation
  if (canonical !== expectedCanonical) {
    errors.push(
      'Canonical mismatch for ' +
      route +
      ': ' +
      (canonical || 'missing')
    );
  }

  // Title validation
  if (!title) {
    errors.push('Title missing for ' + route);
  }

  // Description validation
  if (!description || !description.trim()) {
    errors.push('Meta description missing for ' + route);
  }

  // H1 validation
  if (h1Count !== 1) {
    errors.push(
      'Expected one H1 in ' + route + '; found ' + h1Count
    );
  }
}

// Final result
if (errors.length > 0) {
  console.error(
    'SEO validation failed with ' + errors.length + ' issue(s):'
  );

  for (const error of errors.slice(0, 80)) {
    console.error('- ' + error);
  }

  if (errors.length > 80) {
    console.error(
      '...and ' + (errors.length - 80) + ' more issue(s).'
    );
  }

  process.exit(1);
}

// Build success
console.log(
  'SEO validation passed: ' +
  sitemapRoutes.length +
  ' sitemap URLs matched App routes; all prerendered pages have valid canonicals, titles, descriptions and one H1.'
);
