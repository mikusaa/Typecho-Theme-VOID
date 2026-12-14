<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

class VOID_Content_Transform_Videos
{
    public static function transform($content, $feedMode = false)
    {
        if (!is_string($content) || $content === '' || stripos($content, '<video') === false) {
            return $content;
        }

        return VOID_Content_HtmlScanner::scan(
            $content,
            null,
            static function ($tag, $tagInfo, $source, $tagStart, $tagEnd, $protected) use ($feedMode) {
                if (!$protected && null !== $tagInfo && !$tagInfo['closing'] && $tagInfo['name'] === 'video') {
                    return self::rewriteOpeningTag($tag, (bool) $feedMode);
                }

                return null;
            },
            true
        );
    }

    private static function rewriteOpeningTag($tag, $feedMode)
    {
        $attributes = VOID_Content_HtmlScanner::parseAttributes($tag);
        if (array_key_exists('data-void-video-raw', $attributes)) {
            return null;
        }

        if (!preg_match('/\A(<\s*video)(.*?)\s*(\/?\s*>)\z/is', $tag, $parts)) {
            return null;
        }

        $hasControls = array_key_exists('controls', $attributes);
        $hasPlaysInline = array_key_exists('playsinline', $attributes);

        $cleanedAttrs = preg_replace(
            '/\s+(?:autoplay|preload|data-void-video)(?=\s|=|\z)(?:\s*=\s*(?:"[^"]*(?:"|\z)|\'[^\']*(?:\'|\z)|[^\s"\'=<>`]+))?/i',
            '',
            $parts[2]
        );
        if (!is_string($cleanedAttrs)) {
            $cleanedAttrs = $parts[2];
        }

        $appended = ' preload="none"';
        if (!$hasControls) {
            if (!$hasPlaysInline) {
                $appended .= ' playsinline';
            }
            $appended .= ' controls';
            if (!$feedMode) {
                $appended .= ' data-void-video="gif"';
            }
        } elseif (!$feedMode) {
            $appended .= ' data-void-video="controls"';
        }

        return $parts[1] . $cleanedAttrs . $appended . $parts[3];
    }
}
