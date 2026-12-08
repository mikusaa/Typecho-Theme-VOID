<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

class VOID_Content_Transform_PhotoSets
{
    public static function transform($content, $largePhotoSet)
    {
        if (!is_string($content) || stripos($content, '[photos') === false) {
            return $content;
        }

        $containerClass = $largePhotoSet ? 'photos large' : 'photos';
        $pattern = '/(?:<p>\s*)?\[photos(?=\s|\])[^\]]*\](.*?)\[\/photos\](?:\s*<\/p>)?/is';
        return preg_replace_callback(
            $pattern,
            static function ($match) use ($containerClass) {
                return self::render($match, $containerClass);
            },
            $content
        );
    }

    /**
     * Unwrap rendered sets for Feed, or remove them with their contents for excerpts.
     */
    public static function unwrap($content, $removeContents)
    {
        if (!is_string($content) || stripos($content, '<div') === false) {
            return $content;
        }

        return VOID_Content_HtmlScanner::scan(
            $content,
            null,
            static function ($tag, $tagInfo, $source, $tagStart, $tagEnd) use ($removeContents) {
                if (null !== $tagInfo && !$tagInfo['closing'] && !$tagInfo['selfClosing']
                    && $tagInfo['name'] === 'div' && self::isContainerTag($tag)) {
                    $closing = VOID_Content_HtmlScanner::findClosingElement($source, 'div', $tagEnd + 1);
                    if (null !== $closing) {
                        $replacement = $removeContents
                            ? ''
                            : self::unwrap(substr($source, $tagEnd + 1, $closing[0] - $tagEnd - 1), false);
                        return array($replacement, $closing[1] + 1);
                    }
                }
                return null;
            }
        );
    }

    private static function render($match, $containerClass)
    {
        $content = preg_replace('/<br\s*\/?>/i', '', $match[1]);
        $content = str_replace(array('<p>', '</p>'), '', $content);
        $content = trim($content);
        preg_match_all('/<figure\b[^>]*>/i', $content, $figures);
        $count = 0;
        foreach ($figures[0] as $figure) {
            if (VOID_Content_HtmlScanner::hasAttribute($figure, 'data-void-image-item')) {
                $count++;
            }
        }
        $layout = $count === 2 ? 'pair' : ($count >= 3 ? 'strip' : 'single');
        $accessibility = $layout === 'strip'
            ? ' tabindex="0" role="region" aria-label="横向图片集，共 ' . $count . ' 张"'
            : '';

        return '<div class="' . $containerClass
            . '" data-void-photo-set data-void-photo-count="' . $count
            . '" data-void-photo-layout="' . $layout . '"' . $accessibility . '>'
            . $content . '</div>';
    }

    private static function isContainerTag($tag)
    {
        $attributes = VOID_Content_HtmlScanner::parseAttributes($tag);
        if (array_key_exists('data-void-photo-set', $attributes)) {
            return true;
        }

        return isset($attributes['class']) && is_string($attributes['class'])
            && in_array('photos', preg_split('/\s+/', trim($attributes['class'])), true);
    }
}
