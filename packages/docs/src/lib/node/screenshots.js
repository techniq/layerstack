/**
 * LayerChart Screenshot Extractor
 *
 * This script generates screenshots for all examples in the docs/src/examples directory
 * using Playwright.
 *
 * @description
 * Scans all .svelte files in docs/src/examples and generates screenshots by:
 * - Cleaning up orphaned screenshots from renamed/moved/deleted examples
 * - Using MD5 checksums to detect file changes and regenerate screenshots when needed
 * - Navigating to /example/[componentName]/[exampleName]
 * - Including components nested a folder (or more) down, named by their path (e.g. `webgl/Points`)
 * - Capturing screenshots in both light and dark mode
 * - Saving as WebP in multiple sizes for responsive loading:
 *   docs/static/screenshots/[componentName]/[exampleName]-{light|dark}-{800|400|240}w.webp
 * - Skipping screenshots that already exist and haven't changed
 * - Storing checksums inline with each example in index.json for change detection
 *
 * @usage
 * pnpm generate:screenshots         # Generate only changed screenshots
 * pnpm generate:screenshots --all   # Generate all screenshots (ignore checksums)
 *
 * @example
 * // Generates screenshots and index like:
 * // docs/static/screenshots/Area/basic-light-800w.webp
 * // docs/static/screenshots/Area/basic-light-400w.webp
 * // docs/static/screenshots/Area/basic-light-240w.webp
 * // docs/static/screenshots/Area/basic-dark-800w.webp
 * // docs/static/screenshots/Area/basic-dark-400w.webp
 * // docs/static/screenshots/Area/basic-dark-240w.webp
 * // docs/static/screenshots/index.json (with inline checksums per example)
 */
import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';
import crypto from 'crypto';
import sharp from 'sharp';
let EXAMPLES_DIR = '';
let SCREENSHOTS_DIR = '';
let INDEX_FILE = '';
let BASE_URL = process.env.BASE_URL || 'http://localhost:3002';
let SCREENSHOT_ROUTE_BASE = '/docs/screenshot';
// Viewport size for screenshots
let VIEWPORT = {
  width: 800,
  height: 1000,
};
// Image sizes to generate (width in pixels)
// Full size (800), half (400), 30% (240)
let IMAGE_SIZES = [800, 400, 240];
// Limit for testing (set to undefined to process all)
let TEST_LIMIT = undefined;
// Parse command line arguments
let FORCE_ALL = false;
/**
 * Calculate MD5 checksum of a file
 */
function calculateChecksum(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  return crypto.createHash('md5').update(content).digest('hex');
}
/**
 * Load checksums and heights from index.json file (inline in examples)
 */
function loadIndex() {
  const checksums = {};
  const heights = {};
  if (fs.existsSync(INDEX_FILE)) {
    try {
      const content = fs.readFileSync(INDEX_FILE, 'utf-8');
      const indexData = JSON.parse(content);
      // Extract checksums and heights from inline example entries
      if (indexData.components) {
        for (const componentGroup of indexData.components) {
          for (const example of componentGroup.examples || []) {
            const key = `${componentGroup.component}/${example.name}`;
            if (example.checksum) {
              checksums[key] = example.checksum;
            }
            if (typeof example.height === 'number') {
              heights[key] = example.height;
            }
          }
        }
      }
    } catch (error) {
      console.warn('Failed to load index.json, starting fresh');
      return { checksums: {}, heights: {} };
    }
  }
  return { checksums, heights };
}
/**
 * Check if example file has changed since last screenshot
 */
function hasExampleChanged(component, example, filePath, checksums) {
  const key = `${component}/${example}`;
  const currentChecksum = calculateChecksum(filePath);
  const previousChecksum = checksums[key];
  return !previousChecksum || previousChecksum !== currentChecksum;
}
/**
 * Get all example files from the examples directory.
 *
 * Any folder holding `.svelte` files is a component, named by its path from `dir` (e.g. `Area`,
 * or `webgl/Points` for a package whose components are grouped a folder down)
 */
function getExampleFiles(dir, prefix = '') {
  const examples = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const componentName = prefix + entry.name;
    const componentDir = path.join(dir, entry.name);
    const exampleFiles = fs.readdirSync(componentDir, { withFileTypes: true });
    for (const exampleFile of exampleFiles) {
      if (exampleFile.isFile() && exampleFile.name.endsWith('.svelte')) {
        examples.push({
          component: componentName,
          example: exampleFile.name.replace('.svelte', ''),
          filePath: path.join(componentDir, exampleFile.name),
        });
      }
    }
    examples.push(...getExampleFiles(componentDir, `${componentName}/`));
  }
  return examples.sort((a, b) => {
    const compA = `${a.component}/${a.example}`;
    const compB = `${b.component}/${b.example}`;
    return compA.localeCompare(compB);
  });
}
/**
 * Ensure directory exists
 */
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}
/**
 * Check if all screenshot sizes already exist for a mode
 */
function screenshotExists(componentName, exampleName, mode) {
  // Check if all WebP sizes exist
  return IMAGE_SIZES.every((size) => {
    const screenshotPath = path.join(
      SCREENSHOTS_DIR,
      componentName,
      `${exampleName}-${mode}-${size}w.webp`
    );
    return fs.existsSync(screenshotPath);
  });
}
/**
 * Open an example on the screenshot route and wait for it to be ready
 */
async function openExample(page, componentName, exampleName) {
  const url = `${BASE_URL}${SCREENSHOT_ROUTE_BASE}/${componentName}/${exampleName}`;
  await page.goto(url, { waitUntil: 'networkidle' });
  // wait for the page to be ready
  await page.waitForLoadState('domcontentloaded');
  // wait if the lazy-loaded element found
  if ((await page.locator('.screenshot-delay').count()) > 0) {
    await page.waitForTimeout(2000);
  }
}

/**
 * The example's rendered height in pixels (its `.example` element, at the screenshot viewport's
 * width), so a docs page can hold its space before it renders.  Read before controls are hidden,
 * as they take up space on the page.  `undefined` if there's no `.example`.
 */
async function measureHeight(page) {
  const example = page.locator('.example').first();
  if ((await example.count()) === 0) return undefined;
  const height = await example.evaluate((el) => el.getBoundingClientRect().height);
  return height > 0 ? Math.round(height) : undefined;
}

/**
 * Generate screenshots for an example in both light and dark modes
 * Outputs WebP format in multiple sizes for responsive loading
 *
 * @returns the example's height (see `measureHeight`)
 */
async function captureScreenshots(page, componentName, exampleName, modes) {
  const screenshotDir = path.join(SCREENSHOTS_DIR, componentName);
  // Ensure directory exists
  ensureDir(screenshotDir);
  try {
    await openExample(page, componentName, exampleName);
    const height = await measureHeight(page);
    // Hide example controls before taking screenshots
    await page.evaluate(() => {
      const controls = document.querySelectorAll('.screenshot-hidden');
      controls.forEach((control) => {
        control.style.display = 'none';
      });
    });
    // Count .lc-root-container elements
    const rootContainers = page.locator('.lc-root-container');
    const count = await rootContainers.count();
    let element;
    if (count === 1) {
      // Use the single Chart (.lc-root-container)
      element = rootContainers.first();
    } else {
      // Use full Example (.example) if there are 0 (ex. Legend) or multiple Chart (.lc-root-container) elements
      element = page.locator('.example').first();
      if (!(await element.isVisible())) {
        throw new Error('.example not found or visible');
      }
    }
    // Capture screenshots for each mode
    for (const mode of modes) {
      // Set color scheme preference
      await page.emulateMedia({ colorScheme: mode });
      // Capture full-size screenshot as PNG buffer
      const pngBuffer = await element.screenshot({
        omitBackground: true,
      });
      // Generate WebP in multiple sizes
      const sizes = [];
      for (const width of IMAGE_SIZES) {
        const webpPath = path.join(screenshotDir, `${exampleName}-${mode}-${width}w.webp`);
        await sharp(pngBuffer)
          .resize({ width, withoutEnlargement: true })
          .webp({ quality: 80 })
          .toFile(webpPath);
        sizes.push(`${width}w`);
      }
      console.log(`  ✓ ${mode}: ${sizes.join(', ')}`);
    }
    return height;
  } catch (error) {
    console.error(`  ✗ failed:`, error instanceof Error ? error.message : error);
    throw error;
  }
}
/**
 * Clean up orphaned screenshots (files/folders for examples that no longer exist)
 */
function cleanupOrphanedScreenshots(validExamples) {
  console.log('Checking for orphaned screenshots...\n');
  // Create a set of valid example paths for quick lookup (all sizes and modes)
  const validPaths = new Set(
    validExamples.flatMap((ex) =>
      IMAGE_SIZES.flatMap((size) => [
        `${ex.component}/${ex.example}-light-${size}w.webp`,
        `${ex.component}/${ex.example}-dark-${size}w.webp`,
      ])
    )
  );
  // Create a set of valid component names
  const validComponents = new Set(validExamples.map((ex) => ex.component));
  let removedFiles = 0;
  let removedDirs = 0;
  // Check if screenshots directory exists
  if (!fs.existsSync(SCREENSHOTS_DIR)) {
    console.log('No screenshots directory found, skipping cleanup.\n');
    return;
  }
  // Folders holding a nested component (e.g. `webgl` for `webgl/Points`), kept and walked into
  const parentDirs = new Set(
    [...validComponents].flatMap((name) =>
      name
        .split('/')
        .slice(0, -1)
        .map((_, i, parts) => parts.slice(0, i + 1).join('/'))
    )
  );
  // Walk the component directories in screenshots (a folder down for nested components)
  function cleanupDir(dir, prefix) {
    const screenshotEntries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of screenshotEntries) {
      // Skip non-directories and special files
      if (!entry.isDirectory() || entry.name.startsWith('.')) {
        continue;
      }
      const componentName = prefix + entry.name;
      const componentDir = path.join(dir, entry.name);
      const isComponent = validComponents.has(componentName);
      // Check if this component (or a component nested in it) still exists
      if (!isComponent && !parentDirs.has(componentName)) {
        console.log(`  ✗ Removing orphaned component directory: ${componentName}/`);
        fs.rmSync(componentDir, { recursive: true, force: true });
        removedDirs++;
        continue;
      }
      // Check files within the component directory
      const files = isComponent ? fs.readdirSync(componentDir) : [];
      for (const file of files) {
        // Skip non-WebP/PNG files and hidden files (PNG for legacy cleanup)
        if ((!file.endsWith('.webp') && !file.endsWith('.png')) || file.startsWith('.')) {
          continue;
        }
        const relativePath = `${componentName}/${file}`;
        if (!validPaths.has(relativePath)) {
          const filePath = path.join(componentDir, file);
          console.log(`  ✗ Removing orphaned screenshot: ${relativePath}`);
          fs.unlinkSync(filePath);
          removedFiles++;
        }
      }
      cleanupDir(componentDir, `${componentName}/`);
      // Remove component directory if it's now empty
      const remainingFiles = fs.readdirSync(componentDir);
      if (remainingFiles.length === 0) {
        console.log(`  ✗ Removing empty directory: ${componentName}/`);
        fs.rmdirSync(componentDir);
        removedDirs++;
      }
    }
  }
  cleanupDir(SCREENSHOTS_DIR, '');
  if (removedFiles === 0 && removedDirs === 0) {
    console.log('  ✓ No orphaned screenshots found\n');
  } else {
    console.log(`\n  Removed ${removedFiles} orphaned files and ${removedDirs} directories\n`);
  }
}
export async function generateScreenshots(options) {
  EXAMPLES_DIR = options.examplesDir;
  SCREENSHOTS_DIR = options.screenshotsDir;
  INDEX_FILE = path.join(options.screenshotsDir, 'index.json');
  BASE_URL = options.baseUrl ?? process.env.BASE_URL ?? BASE_URL;
  SCREENSHOT_ROUTE_BASE = options.routeBase ?? '/docs/screenshot';
  FORCE_ALL = options.forceAll ?? false;
  TEST_LIMIT = options.testLimit;
  VIEWPORT = options.viewport ?? VIEWPORT;
  IMAGE_SIZES = options.imageSizes ?? IMAGE_SIZES;
  console.log('LayerChart Screenshot Extractor');
  console.log('================================\n');
  if (FORCE_ALL) {
    console.log('⚡ Running with --all flag: regenerating all screenshots\n');
  }
  // Get all examples
  let examples = getExampleFiles(EXAMPLES_DIR);
  console.log(`Found ${examples.length} examples`);
  // Clean up orphaned screenshots before processing
  cleanupOrphanedScreenshots(examples);
  // Load existing checksums and heights
  const { checksums, heights } = loadIndex();
  const updatedChecksums = {};
  const updatedHeights = {};
  // Limit for testing
  if (TEST_LIMIT !== undefined) {
    examples = examples.slice(0, TEST_LIMIT);
    console.log(`Processing first ${TEST_LIMIT} examples for testing\n`);
  } else {
    console.log();
  }
  // Launch browser
  console.log('Launching browser...');
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    // Screenshots are stills, so examples that animate on their own can settle (and stop
    // redrawing) rather than keep the page too busy to capture
    reducedMotion: 'reduce',
  });
  async function newPage() {
    const page = await context.newPage();
    // Set default timeout to avoid long waits
    page.setDefaultTimeout(5000);
    return page;
  }
  let page = await newPage();
  let processedCount = 0;
  let skippedCount = 0;
  let errorCount = 0;
  const failedExamples = [];
  // Process each example
  for (const example of examples) {
    const { component, example: exampleName, filePath } = example;
    console.log(`\n${component}/${exampleName}`);
    // Check if example file has changed
    const fileChanged = hasExampleChanged(component, exampleName, filePath, checksums);
    // Check if screenshots already exist
    const lightExists = screenshotExists(component, exampleName, 'light');
    const darkExists = screenshotExists(component, exampleName, 'dark');
    // Skip if both screenshots exist and file hasn't changed (unless --all flag is used)
    if (lightExists && darkExists && !fileChanged && !FORCE_ALL) {
      const key = `${component}/${exampleName}`;
      // Keep existing checksum
      updatedChecksums[key] = checksums[key];
      if (heights[key] !== undefined) {
        console.log('  ⊘ Skipped (unchanged)');
        updatedHeights[key] = heights[key];
      } else {
        // Screenshots from before heights were recorded: measure it, leaving the images be
        try {
          await openExample(page, component, exampleName);
          updatedHeights[key] = await measureHeight(page);
          console.log(`  ⊘ Skipped (unchanged), measured height: ${updatedHeights[key]}px`);
        } catch (error) {
          console.error(`  ✗ Height:`, error instanceof Error ? error.message : error);
          await page.close().catch(() => {});
          page = await newPage();
        }
      }
      skippedCount += 2;
      continue;
    }
    // Show reason for regeneration
    if (FORCE_ALL && (lightExists || darkExists)) {
      console.log('  ↻ Force regenerating (--all flag)...');
    } else if (fileChanged && (lightExists || darkExists)) {
      console.log('  ↻ File changed, regenerating...');
    }
    try {
      // Determine which modes need to be captured
      const modesToCapture = [];
      if (!lightExists || fileChanged || FORCE_ALL) {
        modesToCapture.push('light');
      } else {
        console.log('  ⊘ light: already exists');
        skippedCount++;
      }
      if (!darkExists || fileChanged || FORCE_ALL) {
        modesToCapture.push('dark');
      } else {
        console.log('  ⊘ dark: already exists');
        skippedCount++;
      }
      // Capture screenshots if any modes need to be processed
      if (modesToCapture.length > 0) {
        updatedHeights[`${component}/${exampleName}`] = await captureScreenshots(
          page,
          component,
          exampleName,
          modesToCapture
        );
        processedCount += modesToCapture.length;
      }
      // Update checksum after successful capture
      updatedChecksums[`${component}/${exampleName}`] = calculateChecksum(filePath);
    } catch (error) {
      console.error(`  ✗ Error:`, error instanceof Error ? error.message : error);
      errorCount++;
      failedExamples.push(`${component}/${exampleName}`);
      // Keep old checksum (and height) on error to retry next time
      if (checksums[`${component}/${exampleName}`]) {
        updatedChecksums[`${component}/${exampleName}`] = checksums[`${component}/${exampleName}`];
      }
      if (heights[`${component}/${exampleName}`] !== undefined) {
        updatedHeights[`${component}/${exampleName}`] = heights[`${component}/${exampleName}`];
      }
      // Start the next example on a fresh page, as one left busy (or mid-navigation) would
      // fail the examples after it too
      await page.close().catch(() => {});
      page = await newPage();
    }
  }
  // Close browser
  await browser.close();
  // Generate index.json with all examples grouped by component
  console.log('\nGenerating index.json...');
  const examplesByComponent = new Map();
  for (const example of examples) {
    if (!examplesByComponent.has(example.component)) {
      examplesByComponent.set(example.component, []);
    }
    const checksumKey = `${example.component}/${example.example}`;
    const height = updatedHeights[checksumKey];
    examplesByComponent.get(example.component).push({
      name: example.example,
      path: `/example/${example.component}/${example.example}`,
      checksum: updatedChecksums[checksumKey] || '',
      ...(height !== undefined ? { height } : {}),
    });
  }
  // Convert to array and sort
  const componentsList = Array.from(examplesByComponent.entries())
    .map(([component, examples]) => ({
      component,
      examples: examples.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.component.localeCompare(b.component));
  const indexData = {
    generatedAt: new Date().toISOString(),
    totalComponents: componentsList.length,
    totalExamples: examples.length,
    components: componentsList,
  };
  const indexPath = path.join(SCREENSHOTS_DIR, 'index.json');
  fs.writeFileSync(indexPath, JSON.stringify(indexData, null, 2));
  console.log(`✅ Generated ${indexPath} with inline checksums`);
  // Print summary
  console.log('\n================================');
  console.log('Summary:');
  console.log(`  Total examples: ${examples.length}`);
  console.log(`  Screenshots generated: ${processedCount}`);
  console.log(`  Screenshots skipped: ${skippedCount}`);
  console.log(`  Errors: ${errorCount}`);
  if (failedExamples.length > 0) {
    console.log(`\nFailed examples:`);
    for (const name of failedExamples) {
      console.log(`  ✗ ${name}`);
    }
  }
  console.log(`\n✅ Screenshots saved to ${SCREENSHOTS_DIR}`);
}
