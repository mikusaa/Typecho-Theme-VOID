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

    private static function getDimensions($src)
    {
        if (!is_string($src)
            || strpos($src, 'vwid=') === false
            || strpos($src, 'vhei=') === false) {
            return null;
        }

        $parts = parse_url($src);
        if (false === $parts || !is_array($parts)) {
            return null;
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

        if (!isset($parameters['vwid'], $parameters['vhei'])
            || !is_scalar($parameters['vwid'])
            || !is_scalar($parameters['vhei'])) {
            return null;
        }

        $widthText = (string) $parameters['vwid'];
        $heightText = (string) $parameters['vhei'];
        if (!preg_match('/^[1-9][0-9]{0,5}$/D', $widthText)
            || !preg_match('/^[1-9][0-9]{0,5}$/D', $heightText)) {
            return null;
        }

        $width = (int) $widthText;
        $height = (int) $heightText;
        if ($width > 100000 || $height > 100000) {
            return null;
        }

        return array($width, $height);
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
        $displayDimensions = self::getDimensions($srcOriginal);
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

        $escapedSrc = self::escapeHtml($srcOriginal);
        $escapedAlt = self::escapeHtml($alt);
        $figcaption = '';
        if ($alt !== '' && !empty($settings['parseFigcaption'])) {
            $figcaption = '<figcaption>' . $escapedAlt . '</figcaption>';
        }

        if ($feedMode) {
            return '<figure><img src="' . $escapedSrc . '" alt="' . $escapedAlt . '"'
                . $dimensionAttributes . ' decoding="async">' . $figcaption . '</figure>';
        }

        $lazyload = !empty($settings['lazyload']);
        $scriptLazyload = $lazyload && $galleryMode;
        $imageClass = '';
        $imageSrc = $escapedSrc;
        $lazyAttributes = '';

        if ($scriptLazyload) {
            $imageClass = 'lazyload';
            $lazyAttributes = ' data-src="' . $escapedSrc . '"';
            $imageSrc = '';
        } elseif ($lazyload) {
            $lazyAttributes = ' loading="lazy"';
        }

        $classAttribute = $imageClass === '' ? '' : ' class="' . $imageClass . '"';
        $image = '<img data-void-image-content' . $dimensionAttributes . $classAttribute
            . ' alt="' . $escapedAlt . '"' . $lazyAttributes
            . ' src="' . $imageSrc . '" decoding="async">';

        return '<figure data-void-image-item' . $figureAttributes
            . '><a class="void-image-link' . ($scriptLazyload ? ' lazyload-container' : '')
            . '" data-void-image-zoom no-pjax href="' . $escapedSrc . '">' . $image . '</a>'
            . $figcaption . '</figure>';
    }

    private static function escapeHtml($value)
    {
        return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }
}
