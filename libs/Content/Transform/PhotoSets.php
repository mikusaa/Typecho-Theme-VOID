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

    private const TALL_PORTRAIT_RATIO_THRESHOLD = 0.65;

    private static function render($match, $containerClass)
    {
        $content = preg_replace('/<br\s*\/?>/i', '', $match[1]);
        $content = str_replace(array('<p>', '</p>'), '', $content);
        $content = trim($content);
        preg_match_all('/<figure\b[^>]*>/i', $content, $figures);
        $count = 0;
        $ratios = array();
        $hasAllRatios = true;
        $hasTallPortrait = false;

        foreach ($figures[0] as $figure) {
            if (!VOID_Content_HtmlScanner::hasAttribute($figure, 'data-void-image-item')) {
                continue;
            }
            $count++;
            $ratio = self::extractFigureRatio($figure);
            if (null === $ratio) {
                $hasAllRatios = false;
                continue;
            }
            $ratios[] = $ratio;
            if ($ratio < self::TALL_PORTRAIT_RATIO_THRESHOLD) {
                $hasTallPortrait = true;
            }
        }

        $gridAttribute = '';
        if ($count <= 1) {
            $layout = 'single';
        } elseif ($hasTallPortrait || self::hasFigcaption($content)) {
            $layout = 'rows';
        } else {
            $layout = 'grid';
            if ($hasAllRatios && $count <= 4) {
                $gridAttribute = ' data-void-photo-grid="' . self::classifyGridVariant($ratios) . '"';
            }
        }

        return '<div class="' . $containerClass
            . '" data-void-photo-set data-void-photo-count="' . $count
            . '" data-void-photo-layout="' . $layout . '"' . $gridAttribute . '>'
            . $content . '</div>';
    }

    private static function extractFigureRatio($figureTag)
    {
        $attributes = VOID_Content_HtmlScanner::parseAttributes($figureTag);
        if (!isset($attributes['data-void-image-width'], $attributes['data-void-image-height'])) {
            return null;
        }

        $width = (float) $attributes['data-void-image-width'];
        $height = (float) $attributes['data-void-image-height'];
        if (!($width > 0 && $height > 0)) {
            return null;
        }

        return $width / $height;
    }

    private static function hasFigcaption($content)
    {
        if (stripos($content, '<figcaption') === false) {
            return false;
        }

        if (!preg_match_all('/<figcaption\b[^>]*>(.*?)<\/figcaption>/is', $content, $matches)) {
            return false;
        }

        foreach ($matches[1] as $inner) {
            if (trim(strip_tags($inner)) !== '' || stripos($inner, '<img') !== false) {
                return true;
            }
        }

        return false;
    }

    private static function classifyGridVariant($ratios)
    {
        $count = count($ratios);
        if ($count === 2) {
            if ($ratios[0] < 0.95 && $ratios[1] < 0.95) {
                return '2-portrait';
            }
            if ($ratios[0] >= 1.45 && $ratios[1] >= 1.45) {
                return '2-wide';
            }
            return '2';
        }

        if ($count === 3) {
            if ($ratios[0] < 0.95 && $ratios[1] < 0.95 && $ratios[2] < 0.95) {
                return '3-cols';
            }
            if ($ratios[0] < 0.95 && $ratios[1] >= 0.95 && $ratios[2] >= 0.95) {
                return '3-left';
            }
            if ($ratios[2] < 0.95 && $ratios[0] >= 0.95 && $ratios[1] >= 0.95) {
                return '3-right';
            }
            if ($ratios[0] >= 1.1 || ($ratios[0] >= 0.95 && $ratios[1] < 0.95 && $ratios[2] < 0.95)) {
                return '3-top';
            }
            return '3-left';
        }

        if ($count === 4) {
            foreach ($ratios as $ratio) {
                if ($ratio >= 0.95) {
                    return '4';
                }
            }
            return '4-portrait';
        }

        return 'multi';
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
