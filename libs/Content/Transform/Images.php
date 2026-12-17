<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

class VOID_Content_Transform_Images
{
    public static function transform($content, $feedMode, $galleryMode, $settings)
    {
        if (!is_string($content) || $content === '' || stripos($content, '<img') === false) {
            return $content;
        }

        return VOID_Content_HtmlScanner::scan(
            $content,
            null,
            static function ($tag, $tagInfo, $source, $tagStart, $tagEnd, $protected) use ($feedMode, $galleryMode, $settings) {
                if (!$protected && null !== $tagInfo && !$tagInfo['closing'] && $tagInfo['name'] === 'img') {
                    $attributes = VOID_Content_HtmlScanner::parseAttributes($tag);
                    if (!array_key_exists('data-void-image-content', $attributes)) {
                        return self::renderContentImage($tag, $attributes, $feedMode, $galleryMode, $settings);
                    }
                }
                return null;
            },
            true
        );
    }

    public static function getBannerDimensions($banner, $bannerMeta = null)
    {
        if (!is_string($banner)) {
            return null;
        }

        $banner = trim($banner);
        if ($banner === '') {
            return null;
        }

        if (is_string($bannerMeta) && trim($bannerMeta) !== '') {
            $meta = json_decode($bannerMeta, true);
            if (is_array($meta)
                && isset($meta['version'], $meta['source'], $meta['width'], $meta['height'])
                && $meta['version'] === 1
                && is_string($meta['source'])
                && $meta['source'] === $banner
                && is_int($meta['width'])
                && is_int($meta['height'])
                && $meta['width'] >= 1
                && $meta['width'] <= 100000
                && $meta['height'] >= 1
                && $meta['height'] <= 100000) {
                return array($meta['width'], $meta['height']);
            }
        }

        return self::getDimensions($banner);
    }

    private static function parsePositiveDimension($value)
    {
        if (!is_scalar($value)) {
            return null;
        }

        $text = trim((string) $value);
        if (!preg_match('/^[1-9][0-9]{0,5}$/D', $text)) {
            return null;
        }

        $dimension = (int) $text;
        return $dimension <= 100000 ? $dimension : null;
    }

    private static function parseUrlParameters($src)
    {
        $parts = parse_url($src);
        if (false === $parts || !is_array($parts)) {
            return array();
        }

        $parameters = array();
        foreach (array('query', 'fragment') as $partName) {
            if (!isset($parts[$partName]) || !is_string($parts[$partName])) {
                continue;
            }

            $current = array();
            parse_str(html_entity_decode($parts[$partName], ENT_QUOTES | ENT_HTML5, 'UTF-8'), $current);
            $parameters = array_merge($parameters, $current);
        }

        return $parameters;
    }

    private static function getDimensions($src)
    {
        if (!is_string($src)
            || strpos($src, 'vwid=') === false
            || strpos($src, 'vhei=') === false) {
            return null;
        }

        $parameters = self::parseUrlParameters($src);
        if (!isset($parameters['vwid'], $parameters['vhei'])) {
            return null;
        }

        $width = self::parsePositiveDimension($parameters['vwid']);
        $height = self::parsePositiveDimension($parameters['vhei']);
        if (null === $width || null === $height) {
            return null;
        }

        return array($width, $height);
    }

    private static function getAttributeDimensions($attributes)
    {
        if (!isset($attributes['width'], $attributes['height'])) {
            return null;
        }

        $width = self::parsePositiveDimension($attributes['width']);
        $height = self::parsePositiveDimension($attributes['height']);
        if (null === $width || null === $height) {
            return null;
        }

        return array($width, $height);
    }

    private static function isSafeMediaUrl($url)
    {
        if (!is_string($url)) {
            return false;
        }

        $trimmed = trim($url);
        if ($trimmed === '' || preg_match('/[\x00-\x1f\x7f\s]/', $trimmed) === 1) {
            return false;
        }

        if ($trimmed[0] === '/') {
            if (isset($trimmed[1]) && $trimmed[1] === '/') {
                return false;
            }
            if (strpos($trimmed, '\\') !== false || preg_match('#(^|/)\.\.(/|$)#', $trimmed) === 1) {
                return false;
            }
            return true;
        }

        if (filter_var($trimmed, FILTER_VALIDATE_URL) === false) {
            return false;
        }

        $scheme = strtolower((string) parse_url($trimmed, PHP_URL_SCHEME));
        return $scheme === 'http' || $scheme === 'https';
    }

    private static function deriveDefaultPosterFilename($baseUrl)
    {
        if (!self::isSafeMediaUrl($baseUrl)) {
            return null;
        }

        $parts = parse_url($baseUrl);
        if (false === $parts || !is_array($parts)) {
            return null;
        }

        $path = isset($parts['path']) && is_string($parts['path']) ? $parts['path'] : '';
        $slashPos = strrpos($path, '/');
        $filename = false === $slashPos ? $path : substr($path, $slashPos + 1);
        if ($filename === '' || str_ends_with(strtolower($filename), '.poster.webp')) {
            return null;
        }

        $dotPos = strrpos($filename, '.');
        if (false === $dotPos || $dotPos <= 0 || $dotPos >= strlen($filename) - 1) {
            return null;
        }

        return substr($filename, 0, $dotPos) . '.poster.webp';
    }

    private static function resolvePosterUrl($baseUrl, $posterValue)
    {
        if (!is_scalar($posterValue)) {
            return null;
        }

        $poster = trim((string) $posterValue);
        if ($poster === '' || $poster === '1') {
            $poster = self::deriveDefaultPosterFilename($baseUrl);
            if (null === $poster) {
                return null;
            }
        } elseif ($poster === '0' || strtolower($poster) === 'false') {
            return null;
        }

        if (self::isSafeMediaUrl($poster)) {
            return $poster;
        }

        // 同目录文件名：不允许路径分隔符、协议冒号、查询/片段、控制字符及 .. 片段
        if (preg_match('/\A[^\/\\\\:\s?#\x00-\x1f\x7f]+\z/', $poster) !== 1
            || $poster === '.'
            || $poster === '..'
            || strpos($poster, '..') !== false) {
            return null;
        }

        $parts = parse_url($baseUrl);
        if (false === $parts || !is_array($parts)) {
            return null;
        }

        $path = isset($parts['path']) && is_string($parts['path']) ? $parts['path'] : '';
        $slashPos = strrpos($path, '/');
        $dir = false === $slashPos ? '' : substr($path, 0, $slashPos + 1);

        if (isset($parts['scheme'], $parts['host'])) {
            $scheme = strtolower((string) $parts['scheme']);
            if ($scheme !== 'http' && $scheme !== 'https') {
                return null;
            }
            $origin = $scheme . '://' . $parts['host'];
            if (isset($parts['port'])) {
                $origin .= ':' . $parts['port'];
            }
            if ($dir === '') {
                $dir = '/';
            }
            return $origin . $dir . $poster;
        }

        if ($dir !== '' && $dir[0] === '/') {
            if (isset($dir[1]) && $dir[1] === '/') {
                return null;
            }
            return $dir . $poster;
        }

        return null;
    }

    private static function stripUrlParam($url, $paramName)
    {
        $parts = parse_url($url);
        if (false === $parts || !is_array($parts)) {
            return $url;
        }

        $changed = false;
        foreach (array('query', 'fragment') as $partName) {
            if (!isset($parts[$partName]) || !is_string($parts[$partName])) {
                continue;
            }

            $segments = explode('&', $parts[$partName]);
            $kept = array();
            $prefix = $paramName . '=';
            foreach ($segments as $segment) {
                if ($segment === $paramName || str_starts_with($segment, $prefix)) {
                    $changed = true;
                    continue;
                }
                if ($segment !== '') {
                    $kept[] = $segment;
                }
            }

            if ($kept === array()) {
                unset($parts[$partName]);
            } else {
                $parts[$partName] = implode('&', $kept);
            }
        }

        if (!$changed) {
            return $url;
        }

        $rebuilt = '';
        if (isset($parts['scheme'])) {
            $rebuilt .= $parts['scheme'] . '://';
        }
        if (isset($parts['user'])) {
            $rebuilt .= $parts['user'];
            if (isset($parts['pass'])) {
                $rebuilt .= ':' . $parts['pass'];
            }
            $rebuilt .= '@';
        }
        if (isset($parts['host'])) {
            $rebuilt .= $parts['host'];
        }
        if (isset($parts['port'])) {
            $rebuilt .= ':' . $parts['port'];
        }
        if (isset($parts['path'])) {
            $rebuilt .= $parts['path'];
        }
        if (isset($parts['query']) && $parts['query'] !== '') {
            $rebuilt .= '?' . $parts['query'];
        }
        if (isset($parts['fragment']) && $parts['fragment'] !== '') {
            $rebuilt .= '#' . $parts['fragment'];
        }

        return $rebuilt;
    }

    private static function resolveAnimatedMedia($srcOriginal, $attributes)
    {
        if (isset($attributes['data-animated-src']) && is_string($attributes['data-animated-src'])) {
            $animatedRaw = trim(html_entity_decode($attributes['data-animated-src'], ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            if ($animatedRaw !== '' && $animatedRaw !== $srcOriginal && self::isSafeMediaUrl($animatedRaw)) {
                return array(
                    'poster' => $srcOriginal,
                    'animated' => $animatedRaw
                );
            }
            return null;
        }

        if (strpos($srcOriginal, 'vposter') === false) {
            return null;
        }

        $parameters = self::parseUrlParameters($srcOriginal);
        if (!isset($parameters['vposter'])) {
            return null;
        }

        $posterUrl = self::resolvePosterUrl($srcOriginal, $parameters['vposter']);
        if (null === $posterUrl) {
            return null;
        }

        $animatedUrl = self::stripUrlParam($srcOriginal, 'vposter');
        if ($animatedUrl === '' || $animatedUrl === $posterUrl) {
            return null;
        }

        return array(
            'poster' => $posterUrl,
            'animated' => $animatedUrl
        );
    }

    private static function renderContentImage($tag, $attributes, $feedMode, $galleryMode, $settings)
    {
        if (!isset($attributes['src'])) {
            return $tag;
        }

        $srcOriginal = html_entity_decode($attributes['src'], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        if ($srcOriginal === '') {
            return $tag;
        }

        $alt = isset($attributes['alt'])
            ? html_entity_decode($attributes['alt'], ENT_QUOTES | ENT_HTML5, 'UTF-8')
            : '';
        $animatedMedia = self::resolveAnimatedMedia($srcOriginal, $attributes);

        $displayDimensions = self::getDimensions($srcOriginal);
        if (null === $displayDimensions && null !== $animatedMedia) {
            $displayDimensions = self::getDimensions($animatedMedia['animated']);
        }
        if (null === $displayDimensions) {
            $displayDimensions = self::getAttributeDimensions($attributes);
        }

        $dimensionAttributes = '';
        $figureAttributes = '';

        if (null !== $displayDimensions) {
            $width = $displayDimensions[0];
            $height = $displayDimensions[1];
            $ratio = rtrim(rtrim(number_format($width / $height, 4, '.', ''), '0'), '.');
            $dimensionAttributes = ' width="' . $width . '" height="' . $height . '"';
            $figureAttributes = ' data-void-image-width="' . $width
                . '" data-void-image-height="' . $height
                . '" style="--void-image-ratio: ' . $ratio . '"';
        }

        $escapedAlt = self::escapeHtml($alt);
        $figcaption = '';
        if ($alt !== '' && !empty($settings['parseFigcaption'])) {
            $figcaption = '<figcaption>' . $escapedAlt . '</figcaption>';
        }

        if ($feedMode) {
            $feedSrc = null !== $animatedMedia ? $animatedMedia['animated'] : $srcOriginal;
            return '<figure><img src="' . self::escapeHtml($feedSrc) . '" alt="' . $escapedAlt . '"'
                . $dimensionAttributes . ' decoding="async">' . $figcaption . '</figure>';
        }

        $displaySrc = null !== $animatedMedia ? $animatedMedia['poster'] : $srcOriginal;
        $linkHref = null !== $animatedMedia ? $animatedMedia['animated'] : $srcOriginal;
        $escapedDisplaySrc = self::escapeHtml($displaySrc);
        $escapedLinkHref = self::escapeHtml($linkHref);

        $lazyload = !empty($settings['lazyload']);
        $scriptLazyload = $lazyload && $galleryMode;
        $imageClass = '';
        $imageSrc = $escapedDisplaySrc;
        $lazyAttributes = '';

        if ($scriptLazyload) {
            $imageClass = 'lazyload';
            $lazyAttributes = ' data-src="' . $escapedDisplaySrc . '"';
            $imageSrc = '';
        } elseif ($lazyload) {
            $lazyAttributes = ' loading="lazy"';
        }

        $animatedImageAttributes = '';
        if (null !== $animatedMedia) {
            $figureAttributes .= ' data-void-animated-image';
            $animatedImageAttributes = ' data-void-animated-src="' . $escapedLinkHref
                . '" data-void-poster-src="' . $escapedDisplaySrc . '"';
        }

        $classAttribute = $imageClass === '' ? '' : ' class="' . $imageClass . '"';
        $image = '<img data-void-image-content' . $dimensionAttributes . $classAttribute
            . ' alt="' . $escapedAlt . '"' . $lazyAttributes
            . $animatedImageAttributes
            . ' src="' . $imageSrc . '" decoding="async">';

        return '<figure data-void-image-item' . $figureAttributes
            . '><a class="void-image-link' . ($scriptLazyload ? ' lazyload-container' : '')
            . '" data-void-image-zoom no-pjax href="' . $escapedLinkHref . '">' . $image . '</a>'
            . $figcaption . '</figure>';
    }

    private static function escapeHtml($value)
    {
        return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }
}
