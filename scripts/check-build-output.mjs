import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import editorSourcePaths from './editor-sources.cjs';
import headerSourcePaths from './header-sources.cjs';
import voidSourcePaths from './void-sources.cjs';
import { checkFontsourceBuild } from './check-fontsource-build.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootSources = Object.freeze([
    'LICENSE',
    'README.md',
    'screenshot.webp',
    'advanceSetting.sample.json',
    'change-log.md'
]);
const staticTrees = Object.freeze([
    'assets/libs/mathjax',
    'assets/libs/emotes/quyin',
    'assets/libs/emotes/bilibili',
    'assets/libs/emotes/mihoyo',
    'assets/libs/emotes/aru',
    'assets/libs/emotes/packs',
    'assets/libs/emotes/bangumi'
]);
const staticFiles = Object.freeze([
    'assets/VOIDCacheRule.js',
    'assets/libs/littlefoot/LICENSE',
    'assets/libs/octicons/LICENSE',
    'assets/libs/pangu/LICENSE',
    'assets/libs/photoswipe/LICENSE',
    'assets/libs/tocbot/LICENSE',
    'assets/libs/emotes/packs.json'
]);
const developmentAssets = Object.freeze([
    'assets/VOID.css',
    'assets/VOID.js',
    'assets/bundle.css',
    'assets/bundle.js',
    'assets/bundle-header.js',
    'assets/check_update.js',
    'assets/editor-admin.css',
    'assets/editor.js',
    'assets/header.js',
    'assets/service-worker-registration.js',
    'assets/libs/emotes/emote-picker.css',
    'assets/libs/emotes/emote-picker.js',
    'assets/libs/photoswipe/photoswipe.css',
    'assets/libs/photoswipe/photoswipe-bundle.js',
    'assets/libs/prism/prism.js',
    'assets/libs/hyphen/hyphen.js'
]);
const productionAssets = Object.freeze([
    ['assets', /^VOID-[a-f0-9]+\.css$/],
    ['assets', /^VOID-[a-f0-9]+\.js$/],
    ['assets', /^bundle-[a-f0-9]+\.css$/],
    ['assets', /^bundle-[a-f0-9]+\.js$/],
    ['assets', /^bundle-header-[a-f0-9]+\.js$/],
    ['assets', /^check_update-[a-f0-9]+\.js$/],
    ['assets', /^editor-admin-[a-f0-9]+\.css$/],
    ['assets', /^editor-[a-f0-9]+\.js$/],
    ['assets', /^header-[a-f0-9]+\.js$/],
    ['assets', /^service-worker-registration-[a-f0-9]+\.js$/],
    ['assets/libs/emotes', /^emote-picker-[a-f0-9]+\.css$/],
    ['assets/libs/emotes', /^emote-picker-[a-f0-9]+\.js$/],
    ['assets/libs/photoswipe', /^photoswipe-[a-f0-9]+\.css$/],
    ['assets/libs/photoswipe', /^photoswipe-bundle-[a-f0-9]+\.js$/],
    ['assets/libs/prism', /^prism-[a-f0-9]+\.js$/],
    ['assets/libs/hyphen', /^hyphen-[a-f0-9]+\.js$/]
]);

async function listFiles(directory, prefix = '') {
    const files = [];
    const entries = await fs.readdir(directory, { withFileTypes: true });

    for (const entry of entries) {
        const relativePath = path.posix.join(prefix, entry.name);
        const absolutePath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            files.push(...await listFiles(absolutePath, relativePath));
        } else if (entry.isFile()) {
            files.push(relativePath);
        } else {
            throw new Error(`Unsupported output entry: ${absolutePath}`);
        }
    }

    return files.sort();
}

async function assertFileExists(filePath) {
    const stats = await fs.stat(filePath).catch((error) => {
        if (error && error.code === 'ENOENT') {
            throw new Error(`Missing build output: ${filePath}`);
        }
        throw error;
    });
    if (!stats.isFile()) {
        throw new Error(`Expected a build file: ${filePath}`);
    }
}

async function assertFileEqual(sourcePath, outputPath) {
    const [source, output] = await Promise.all([
        fs.readFile(sourcePath),
        fs.readFile(outputPath).catch((error) => {
            if (error && error.code === 'ENOENT') {
                throw new Error(`Missing copied runtime file: ${outputPath}`);
            }
            throw error;
        })
    ]);
    if (!source.equals(output)) {
        throw new Error(`Copied runtime file differs from source: ${outputPath}`);
    }
}

async function assertAssembledSource(sourcePaths, outputPath) {
    const sources = await Promise.all(sourcePaths.map((relativePath) =>
        fs.readFile(path.join(repositoryRoot, ...relativePath.split('/')), 'utf8')
    ));
    const expected = sources.join('\n');
    const actual = await fs.readFile(outputPath, 'utf8');

    if (actual !== expected) {
        throw new Error(`Assembled source differs from manifest order: ${outputPath}`);
    }
}

async function assertTreeEqual(relativePath, outputRoot) {
    const sourceRoot = path.join(repositoryRoot, ...relativePath.split('/'));
    const destinationRoot = path.join(outputRoot, ...relativePath.split('/'));
    const [sourceFiles, outputFiles] = await Promise.all([
        listFiles(sourceRoot),
        listFiles(destinationRoot)
    ]);

    if (JSON.stringify(sourceFiles) !== JSON.stringify(outputFiles)) {
        throw new Error(`${relativePath} output file list differs from source`);
    }
    for (const file of sourceFiles) {
        await assertFileEqual(path.join(sourceRoot, file), path.join(destinationRoot, file));
    }
}

async function discoverRuntimePhp() {
    const rootEntries = await fs.readdir(repositoryRoot, { withFileTypes: true });
    const rootPhp = rootEntries
        .filter((entry) => entry.isFile() && entry.name.endsWith('.php'))
        .map((entry) => entry.name);
    const nestedPhp = [];

    for (const directory of ['includes', 'libs']) {
        const files = await listFiles(path.join(repositoryRoot, directory));
        nestedPhp.push(...files
            .filter((file) => file.endsWith('.php'))
            .map((file) => path.posix.join(directory, file)));
    }
    return [...rootPhp, ...nestedPhp].sort();
}

async function requireSingleAsset(outputRoot, directory, pattern) {
    const directoryPath = path.join(outputRoot, ...directory.split('/'));
    const entries = await fs.readdir(directoryPath, { withFileTypes: true });
    const matches = entries
        .filter((entry) => entry.isFile() && pattern.test(entry.name))
        .map((entry) => path.posix.join(directory, entry.name));
    if (matches.length !== 1) {
        throw new Error(`${directory}/${pattern} matched ${matches.length} build files`);
    }
    return matches[0];
}

async function checkPhpAssetReferences(outputRoot, assets) {
    const runtimePhp = await discoverRuntimePhp();
    const phpFiles = runtimePhp.map((relativePath) =>
        path.join(outputRoot, ...relativePath.split('/'))
    );
    const sources = await Promise.all(phpFiles.map((filePath) => fs.readFile(filePath, 'utf8')));
    const combined = sources.join('\n');
    const headIndex = runtimePhp.indexOf('includes/head.php');
    const headSource = headIndex >= 0 ? sources[headIndex] : '';

    for (const asset of assets) {
        const reference = `/assets/${asset.slice('assets/'.length)}`;
        if (!combined.includes(reference)) {
            throw new Error(`Build PHP does not reference ${asset}`);
        }
        if (asset.startsWith('assets/libs/') && !headSource.includes(reference)) {
            throw new Error(`Build includes/head.php does not reference lazy asset ${asset}`);
        }
    }
}

async function latestRevisionManifestTime() {
    const revisionRoot = path.join(repositoryRoot, 'temp/rev');
    const manifests = (await listFiles(revisionRoot).catch((error) => {
        if (error && error.code === 'ENOENT') {
            return [];
        }
        throw error;
    })).filter((file) => path.posix.basename(file) === 'rev-manifest.json');
    if (manifests.length === 0) {
        throw new Error(`Missing revision manifests: ${revisionRoot}`);
    }

    let latest = 0;
    for (const file of manifests) {
        const stats = await fs.stat(path.join(revisionRoot, ...file.split('/')));
        latest = Math.max(latest, Math.floor(stats.mtimeMs));
    }
    return latest;
}

// 改写了哈希引用的 PHP 必须带本次构建的 mtime，否则按时间同步的部署和 OPcache 会沿用旧模板
async function checkRewrittenPhpTimes(outputRoot) {
    const manifestTime = await latestRevisionManifestTime();
    let rewritten = 0;

    for (const relativePath of await discoverRuntimePhp()) {
        const outputPath = path.join(outputRoot, ...relativePath.split('/'));
        const [source, output, stats] = await Promise.all([
            fs.readFile(path.join(repositoryRoot, ...relativePath.split('/'))),
            fs.readFile(outputPath),
            fs.stat(outputPath)
        ]);
        if (source.equals(output)) {
            continue;
        }
        rewritten += 1;
        if (Math.floor(stats.mtimeMs) < manifestTime) {
            throw new Error(`Rewritten build PHP keeps a pre-build mtime: ${relativePath}`);
        }
    }
    if (rewritten === 0) {
        throw new Error('No build PHP was rewritten to reference revisioned assets');
    }
}

async function checkCopiedRuntime(outputRoot, mode) {
    const runtimePhp = await discoverRuntimePhp();
    for (const relativePath of runtimePhp) {
        const outputPath = path.join(outputRoot, ...relativePath.split('/'));
        await assertFileExists(outputPath);
        if (mode === 'development') {
            await assertFileEqual(
                path.join(repositoryRoot, ...relativePath.split('/')),
                outputPath
            );
        }
    }

    for (const relativePath of rootSources) {
        await assertFileEqual(
            path.join(repositoryRoot, ...relativePath.split('/')),
            path.join(outputRoot, ...relativePath.split('/'))
        );
    }
    for (const relativePath of staticFiles) {
        await assertFileEqual(
            path.join(repositoryRoot, ...relativePath.split('/')),
            path.join(outputRoot, ...relativePath.split('/'))
        );
    }
    for (const relativePath of staticTrees) {
        await assertTreeEqual(relativePath, outputRoot);
    }

    const iconFiles = await listFiles(path.join(repositoryRoot, 'assets/fonts'));
    for (const relativePath of iconFiles) {
        await assertFileEqual(
            path.join(repositoryRoot, 'assets/fonts', relativePath),
            path.join(outputRoot, 'assets/fonts', relativePath)
        );
    }
}

async function checkForbiddenOutput(outputRoot) {
    const files = await listFiles(outputRoot);
    const documentation = files.find((file) =>
        file === 'advanceSetting.md' || file === 'docs/advanceSetting.md'
    );
    if (documentation) {
        throw new Error(`Documentation-only file is present in the theme unit: ${documentation}`);
    }
    const forbidden = files.find((file) =>
        file.startsWith('tests/') ||
        file.startsWith('node_modules/') ||
        file.startsWith('dev-build/') ||
        file.startsWith('build/') ||
        file.startsWith('temp/') ||
        file.startsWith('assets/js/') ||
        file.endsWith('.scss') ||
        file.endsWith('.css.map')
    );
    if (forbidden) {
        throw new Error(`Unexpected source or intermediate file in build: ${forbidden}`);
    }
    return files;
}

export async function checkBuildOutput(options = {}) {
    const mode = options.mode || 'production';
    const outputRoot = options.outputRoot || path.join(
        repositoryRoot,
        mode === 'production' ? 'build' : 'dev-build'
    );
    if (!['production', 'development'].includes(mode)) {
        throw new Error(`Unknown build mode: ${mode}`);
    }

    await checkCopiedRuntime(outputRoot, mode);
    const referencedAssets = [];
    if (mode === 'development') {
        for (const relativePath of developmentAssets) {
            await assertFileExists(path.join(outputRoot, ...relativePath.split('/')));
            referencedAssets.push(relativePath);
        }
        await assertAssembledSource(
            headerSourcePaths,
            path.join(outputRoot, 'assets/header.js')
        );
        await assertAssembledSource(
            editorSourcePaths,
            path.join(outputRoot, 'assets/editor.js')
        );
        await assertAssembledSource(
            voidSourcePaths,
            path.join(outputRoot, 'assets/VOID.js')
        );
    } else {
        for (const [directory, pattern] of productionAssets) {
            referencedAssets.push(await requireSingleAsset(outputRoot, directory, pattern));
        }
        for (const relativePath of developmentAssets) {
            const logicalPath = path.join(outputRoot, ...relativePath.split('/'));
            const exists = await fs.stat(logicalPath).then(() => true, () => false);
            if (exists) {
                throw new Error(`Production build contains an unhashed asset: ${relativePath}`);
            }
        }
        await checkRewrittenPhpTimes(outputRoot);
    }

    await checkPhpAssetReferences(outputRoot, referencedAssets);
    await checkFontsourceBuild({
        repositoryRoot,
        outputRoot: path.join(outputRoot, 'assets/fonts/fontsource'),
        runtimeTemplatePath: path.join(outputRoot, 'includes/head.php')
    });

    const files = await checkForbiddenOutput(outputRoot);
    let bytes = 0;
    for (const file of files) {
        bytes += (await fs.stat(path.join(outputRoot, ...file.split('/')))).size;
    }
    return { bytes, files: files.length, mode, outputRoot };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    try {
        const mode = process.argv[3] || 'production';
        const outputRoot = process.argv[2]
            ? path.resolve(repositoryRoot, process.argv[2])
            : undefined;
        const result = await checkBuildOutput({ mode, outputRoot });
        console.log(
            `${result.mode} build verified: ${result.files} files, ${result.bytes} bytes`
        );
    } catch (error) {
        console.error(`Build output check failed: ${error.message}`);
        process.exitCode = 1;
    }
}
