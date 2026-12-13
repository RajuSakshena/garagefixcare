
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

// Read project files
const app = fs.readFileSync(
  path.join(root, 'src', 'App.tsx'),
  'utf8'
);

const sitemap = fs.readFileSync(
  path.join(root, 'public', 'sitemap.xml'),
  'utf8'
);

// Extract routes from App.tsx
const routePatterns = [
  ...app.matchAll(
    /<Route path="([^"]+)" element=\{<\w+\s*\/>\} \/>/g
  )
].map((match) => {
  const route = match[1];

  const escapedRoute = route.replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&'
  );

  const dynamicRoute = escapedRoute.replace(
    /:[^/]+/g,
    '[^/]+'
  );

  return new RegExp('^' + dynamicRoute + '/?$');
});

// Extract URLs from sitemap
const sitemapRoutes = [
  ...sitemap.matchAll(
    /<loc>https:\/\/www\.garagefixcare\.in(\/[^<]*)?<\/loc>/g
  )
].map((match) => match[1] || '/');

const errors = [];
const seen = new Set();

// Extract HTML attributes regardless of their order
function getAttribute(tag, attribute) {
  const regex = new RegExp(
    '\\b' + attribute + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')',
    'i'
  );

  const match = tag.match(regex);

  return match ? (match[1] ?? match[2]) : undefined;
}

// Find HTML tags by attribute
function getTag(html, tagName, attribute, value) {
  const tags = html.match(
    new RegExp('<' + tagName + '\\b[^>]*>', 'gi')
  ) || [];

  return tags.find((tag) => {
    const attributeValue = getAttribute(tag, attribute);

    return attributeValue &&
      attributeValue.toLowerCase() === value.toLowerCase();
  });
}

// Extract title
function getTitle(html) {
  const match = html.match(
    /<title\b[^>]*>([\s\S]*?)<\/title>/i
  );

  if (!match) return undefined;

  return match[1]
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
}

// Extract meta description
function getDescription(html) {
  const tag = getTag(
    html,
    'meta',
    'name',
    'description'
  );

  return tag
    ? getAttribute(tag, 'content')
    : undefined;
}

// Extract canonical URL
function getCanonical(html) {
  const tag = getTag(
    html,
    'link',
    'rel',
    'canonical'
  );

  return tag
    ? getAttribute(tag, 'href')
    : undefined;
}

// Validate sitemap routes
for (const route of sitemapRoutes) {

  // Check duplicate sitemap URLs
  if (seen.has(route)) {
    errors.push(`Duplicate sitemap URL: ${route}`);
  }

  seen.add(route);

  // Check App.tsx route matching
  if (!routePatterns.some((pattern) => pattern.test(route))) {
    errors.push(
      `Sitemap URL is not matched by an App route: ${route}`
    );

    continue;
  }

  // Resolve prerendered HTML path
  const outputPath = route === '/'
    ? path.join(root, 'dist', 'index.html')
    : path.join(
        root,
        'dist',
        route.replace(/^\/+/, ''),
        'index.html'
      );

  // Check whether prerendered HTML exists
  if (!fs.existsSync(outputPath)) {
    errors.push(
      `Prerendered HTML missing: ${route}`
    );

    continue;
  }

  // Read prerendered HTML
  const html = fs.readFileSync(
    outputPath,
    'utf8'
  );

  // Expected canonical URL
  const expectedCanonical =
    'https://www.garagefixcare.in' + route;

  // Extract SEO metadata
  const canonical = getCanonical(html);
  const title = getTitle(html);
  const description = getDescription(html);

  // Count H1 tags
  const h1Count = [
    ...html.matchAll(/<h1\b[^>]*>/gi)
  ].length;

  // Validate canonical
  if (canonical !== expectedCanonical) {
    errors.push(
      `Canonical mismatch for ${route}: ${canonical || 'missing'}`
    );
  }

  // Validate title
  if (!title || !title.trim()) {
    errors.push(
      `Title missing for ${route}`
    );
  }

  // Validate meta description
  if (!description || !description.trim()) {
    errors.push(
      `Meta description missing for ${route}`
    );
  }

  // Validate H1
  if (h1Count !== 1) {
    errors.push(
      `Expected one H1 in ${route}; found ${h1Count}`
    );
  }
}

// Final validation result
if (errors.length > 0) {

  console.error(
    `SEO validation failed with ${errors.length} issue(s):`
  );

  for (const error of errors.slice(0, 80)) {
    console.error('- ' + error);
  }

  if (errors.length > 80) {
    console.error(
      `...and ${errors.length - 80} more issue(s).`
    );
  }

  process.exit(1);
}

// Build success
console.log(
  `SEO validation passed: ${sitemapRoutes.length} sitemap URLs matched App routes; all prerendered pages have valid canonicals, titles, descriptions and one H1.`
);
