<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

/**
 * Authoritative ordering for Typecho's markdown, contentEx and excerptEx hooks.
 */
class VOID_Content_Pipeline
{
    private const STRIPPED_FEED_ATTRIBUTES = array(
        'no-pjax' => true,
        'class' => true,
        'style' => true,
        'loading' => true
    );

    private static $currentTocId = 0;

    public static function markdown($text)
    {
        return VOID_Content_Transform_Markdown::transform($text);
    }

    public static function contentEx($data, $widget, $last, $settings)
    {
        $text = self::getFilteredText($data, $last);
        if (!is_string($text) || $text === '') {
            return $text;
        }

        $isFeedContext = self::isFeedContext($widget);
        $isGalleryContext = self::isGalleryContext($widget);
        $text = VOID_Content_Transform_Markdown::parseRuby($text);
        $text = VOID_Content_Transform_Images::transform(
            $text,
            $isFeedContext,
            $isGalleryContext,
            $settings
        );
        $text = VOID_Content_Transform_Emotes::transform($text);
        $text = VOID_Content_Transform_PhotoSets::transform(
            $text,
            !empty($settings['largePhotoSet'])
        );
        $text = VOID_Content_Transform_Alerts::transform($text);
        $text = VOID_Content_Transform_Videos::transform($text, $isFeedContext);

        if ($isFeedContext) {
            return self::sanitizeFeedHtml($text);
        }

        return self::parseHeader($text);
    }

    public static function excerptEx($data, $widget, $last, $settings)
    {
        $text = self::getFilteredText($data, $last);
        if (!is_string($text) || $text === '') {
            return $text;
        }

        $text = VOID_Content_Transform_Markdown::parseRuby($text);
        $text = VOID_Content_Transform_Emotes::transform($text);
        $text = VOID_Content_Transform_Alerts::transform($text);
        $text = VOID_Content_Transform_PhotoSets::unwrap($text, true);
        if (stripos($text, '[photos') === false && stripos($text, '[/photos') === false) {
            return $text;
        }

        return preg_replace('/\[(?:photos(?=\s|\])[^\]]*|\/photos\s*)\]/i', '', $text);
    }

    public static function parseHeader($content)
    {
        if (!is_string($content) || stripos($content, '<h') === false) {
            return $content;
        }

        return VOID_Content_HtmlScanner::scan(
            $content,
            null,
            static function ($tag, $tagInfo, $source, $tagStart, $tagEnd, $protected) {
                if (!$protected
                    && null !== $tagInfo
                    && !$tagInfo['closing']
                    && !$tagInfo['selfClosing']
                    && preg_match('/\Ah([2-6])\z/', $tagInfo['name'], $levelMatch)
                    && !VOID_Content_HtmlScanner::hasAttribute($tag, 'id')) {
                    $closing = VOID_Content_HtmlScanner::findClosingElement($source, $tagInfo['name'], $tagEnd + 1);
                    if (null !== $closing) {
                        $full = substr($source, $tagStart, $closing[1] - $tagStart + 1);
                        $attributes = preg_replace('/\A<\s*h[2-6]/i', '', substr($tag, 0, -1));
                        $inner = substr($source, $tagEnd + 1, $closing[0] - $tagEnd - 1);
                        return array(
                            self::parseHeaderCallback(array($full, $levelMatch[1], $attributes, $inner)),
                            $closing[1] + 1
                        );
                    }
                }
                return null;
            },
            true
        );
    }

    public static function parseHeaderCallback($matches)
    {
        if (VOID_Content_HtmlScanner::hasAttribute('<h' . $matches[1] . $matches[2] . '>', 'id')) {
            return $matches[0];
        }

        $id = 'toc_' . (self::$currentTocId++);
        return '<h' . $matches[1] . $matches[2] . ' id="' . $id . '">'
            . $matches[3] . '</h' . $matches[1] . '>';
    }

    private static function getFilteredText($data, $last)
    {
        return null !== $last ? $last : $data;
    }

    private static function isFeedContext($widget)
    {
        if (!is_object($widget) || !isset($widget->parameter)) {
            return false;
        }

        return $widget->parameter->__get('type') == 'feed'
            || (bool) $widget->parameter->__get('isFeed');
    }

    private static function isGalleryContext($widget)
    {
        return is_object($widget) && ($widget->template ?? null) === 'Gallery.php';
    }

    private static function sanitizeFeedHtml($content)
    {
        if (stripos($content, 'board-thumb') !== false) {
            $content = preg_replace_callback(
                '/<a\b([^>]*)>\s*<div\b[^>]*class="board-thumb"[^>]*><\/div>\s*<div\b[^>]*class="board-title"[^>]*>(.*?)<\/div>\s*<\/a>/is',
                function ($matches) {
                    $href = '';
                    if (preg_match('/\bhref="([^"]+)"/i', $matches[1], $hrefMatches)) {
                        $href = $hrefMatches[1];
                    }

                    return '<p><a href="' . $href . '">' . $matches[2] . '</a></p>';
                },
                $content
            );
        }

        if (stripos($content, 'board-list link-list') !== false) {
            $content = preg_replace('/<div class="board-list link-list">\s*(.*?)\s*<\/div>/is', '$1', $content);
        }
        $content = VOID_Content_Transform_PhotoSets::unwrap($content, false);
        return self::stripFeedTagAttributes($content);
    }

    private static function stripFeedTagAttributes($content)
    {
        if (!is_string($content)) {
            return $content;
        }

        return VOID_Content_HtmlScanner::scan(
            $content,
            null,
            static fn ($tag, $tagInfo) => null !== $tagInfo && !$tagInfo['closing']
                ? self::cleanFeedOpeningTag($tag)
                : null,
            false,
            self::cleanFeedOpeningTag(...)
        );
    }

    private static function cleanFeedOpeningTag($tag)
    {
        if (!preg_match('/\A(<\s*[a-z][a-z0-9:_-]*)(.*?)\s*(\/?\s*>)\z/is', $tag, $parts)) {
            return $tag;
        }
        if ($parts[2] === '') {
            return $parts[1] . $parts[3];
        }

        $attrs = preg_replace_callback(
            '/\s+([a-z0-9:_-]+)(?:\s*=\s*(?:"[^"]*(?:"|\z)|\'[^\']*(?:\'|\z)|[^\s"\'=<>`]+))?/i',
            static function ($match) {
                $name = strtolower($match[1]);
                return isset(self::STRIPPED_FEED_ATTRIBUTES[$name]) || str_starts_with($name, 'data-')
                    ? ''
                    : $match[0];
            },
            $parts[2]
        );

        return $parts[1] . $attrs . $parts[3];
    }
}
