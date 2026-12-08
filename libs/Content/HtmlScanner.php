<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

/**
 * Minimal HTML token scanner shared by content transforms.
 */
class VOID_Content_HtmlScanner
{
    private const ASCII_WHITESPACE = " \t\n\r\f\x0b";

    private const VOID_TAGS = array(
        'area' => true,
        'base' => true,
        'br' => true,
        'col' => true,
        'embed' => true,
        'hr' => true,
        'img' => true,
        'input' => true,
        'link' => true,
        'meta' => true,
        'param' => true,
        'source' => true,
        'track' => true,
        'wbr' => true
    );

    private const RAW_TEXT_TAGS = array(
        'script' => true,
        'style' => true,
        'textarea' => true,
        'title' => true
    );

    /**
     * Find the end of a tag-like token without treating quoted > as a boundary.
     */
    public static function findTokenEnd($content, $offset)
    {
        $length = strlen($content);
        $next = $offset + 1 < $length ? $content[$offset + 1] : '';

        if ($next === '/') {
            $nameOffset = $offset + 2 + strspn($content, self::ASCII_WHITESPACE, $offset + 2);
            if ($nameOffset >= $length || !ctype_alpha($content[$nameOffset])) {
                return null;
            }
        } elseif ($next === '!') {
            if ($offset + 4 <= $length && substr_compare($content, '<!--', $offset, 4) === 0) {
                $end = strpos($content, '-->', $offset + 4);
                return false === $end ? $length - 1 : $end + 2;
            }
            if ($offset + 9 <= $length && substr_compare($content, '<![CDATA[', $offset, 9) === 0) {
                $end = strpos($content, ']]>', $offset + 9);
                return false === $end ? $length - 1 : $end + 2;
            }
        } elseif ($next === '?') {
            $end = strpos($content, '?>', $offset + 2);
            return false === $end ? $length - 1 : $end + 1;
        } elseif (!ctype_alpha($next)) {
            return null;
        }

        $index = $offset + 1;
        while ($index < $length) {
            $index += strcspn($content, '>"\'', $index);
            if ($index >= $length) {
                return $length - 1;
            }

            $character = $content[$index];
            if ($character === '>') {
                return $index;
            }

            $closeQuote = strpos($content, $character, $index + 1);
            if (false === $closeQuote) {
                return $length - 1;
            }

            $index = $closeQuote + 1;
        }

        return $length - 1;
    }

    /**
     * Parse the name and boundary properties of an opening or closing tag.
     */
    public static function parseTag($tag)
    {
        if (!preg_match('/\A<\s*(\/?)\s*([a-z][a-z0-9:_-]*)\b/i', $tag, $matches)) {
            return null;
        }

        $name = strtolower($matches[2]);

        return array(
            'name' => $name,
            'closing' => $matches[1] === '/',
            'selfClosing' => isset(self::VOID_TAGS[$name])
                || preg_match('/\/\s*>\z/', $tag) === 1
        );
    }

    /**
     * Find the closing token paired with an opening element.
     */
    public static function findClosingElement($content, $name, $offset)
    {
        if (self::isRawTextTag($name)) {
            return self::findClosingRawTextElement($content, $name, $offset);
        }

        $depth = 1;
        $length = strlen($content);
        while ($offset < $length) {
            $tagStart = strpos($content, '<', $offset);
            if (false === $tagStart) {
                return null;
            }

            $tagEnd = self::findTokenEnd($content, $tagStart);
            if (null === $tagEnd) {
                $offset = $tagStart + 1;
                continue;
            }

            $tag = substr($content, $tagStart, $tagEnd - $tagStart + 1);
            $tagInfo = self::parseTag($tag);
            if (null !== $tagInfo && !$tagInfo['closing'] && !$tagInfo['selfClosing']
                && self::isRawTextTag($tagInfo['name'])) {
                $rawClosing = self::findClosingRawTextElement(
                    $content,
                    $tagInfo['name'],
                    $tagEnd + 1
                );
                if (null === $rawClosing) {
                    return null;
                }
                $offset = $rawClosing[1] + 1;
                continue;
            }

            if (null !== $tagInfo && $tagInfo['name'] === $name) {
                if ($tagInfo['closing']) {
                    $depth--;
                    if ($depth === 0) {
                        return array($tagStart, $tagEnd);
                    }
                } elseif (!$tagInfo['selfClosing']) {
                    $depth++;
                }
            }

            $offset = $tagEnd + 1;
        }

        return null;
    }

    /**
     * Track open code, pre, script, style and textarea elements whose text transforms must skip.
     */
    public static function updateProtectedTags($tag, &$protectedTags)
    {
        if (!preg_match('/\A<\s*(\/?)\s*(code|pre|script|style|textarea)\b/i', $tag, $matches)) {
            return;
        }

        $name = strtolower($matches[2]);
        if ($matches[1] === '') {
            if (!preg_match('/\/\s*>\z/', $tag)) {
                $protectedTags[] = $name;
            }
            return;
        }

        for ($index = count($protectedTags) - 1; $index >= 0; $index--) {
            if ($protectedTags[$index] === $name) {
                array_splice($protectedTags, $index, 1);
                return;
            }
        }
    }

    public static function isRawTextTag($name)
    {
        return isset(self::RAW_TEXT_TAGS[$name]);
    }

    /**
     * Scan HTML tokens once while skipping raw-text bodies and optionally tracking protected tags.
     */
    public static function scan(
        $content,
        $onText = null,
        $onTag = null,
        $trackProtected = false,
        $transformRawOpening = null
    ) {
        if (strpos($content, '<') === false) {
            return null !== $onText ? $onText($content, false) : $content;
        }

        $result = '';
        $offset = 0;
        $length = strlen($content);
        $protectedTags = array();

        while ($offset < $length) {
            $tagStart = strpos($content, '<', $offset);
            if (false === $tagStart) {
                $tail = substr($content, $offset);
                $result .= null !== $onText ? $onText($tail, !empty($protectedTags)) : $tail;
                break;
            }

            if ($tagStart > $offset) {
                $text = substr($content, $offset, $tagStart - $offset);
                $result .= null !== $onText ? $onText($text, !empty($protectedTags)) : $text;
            }

            $tagEnd = self::findTokenEnd($content, $tagStart);
            if (null === $tagEnd) {
                $result .= '<';
                $offset = $tagStart + 1;
                continue;
            }

            $tag = substr($content, $tagStart, $tagEnd - $tagStart + 1);
            $tagInfo = self::parseTag($tag);
            if (null !== $tagInfo && !$tagInfo['closing'] && !$tagInfo['selfClosing']
                && self::isRawTextTag($tagInfo['name'])) {
                $closing = self::findClosingElement($content, $tagInfo['name'], $tagEnd + 1);
                if (null === $closing) {
                    $result .= substr($content, $tagStart);
                    break;
                }

                $result .= null !== $transformRawOpening
                    ? $transformRawOpening($tag) . substr($content, $tagEnd + 1, $closing[1] - $tagEnd)
                    : substr($content, $tagStart, $closing[1] - $tagStart + 1);
                $offset = $closing[1] + 1;
                continue;
            }

            if (null !== $onTag) {
                $handled = $onTag($tag, $tagInfo, $content, $tagStart, $tagEnd, !empty($protectedTags));
                if (is_array($handled)) {
                    $result .= $handled[0];
                    $offset = $handled[1];
                    continue;
                }
                $result .= null !== $handled ? $handled : $tag;
            } else {
                $result .= $tag;
            }

            if ($trackProtected) {
                self::updateProtectedTags($tag, $protectedTags);
            }
            $offset = $tagEnd + 1;
        }

        return $result;
    }

    /**
     * Parse attributes without allowing later duplicates to override the first value.
     */
    public static function parseAttributes($tag)
    {
        if (!preg_match('/\A<\s*[a-z][a-z0-9:_-]*/i', $tag, $tagMatch)) {
            return array();
        }

        $attributes = array();
        if (preg_match_all(
            '~>|/(?=>)|([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)(?:"|\z)|\'([^\']*)(?:\'|\z)|([^\s>]*)))?~s',
            $tag,
            $matches,
            PREG_SET_ORDER | PREG_UNMATCHED_AS_NULL,
            strlen($tagMatch[0])
        )) {
            foreach ($matches as $match) {
                if (null === $match[1]) {
                    break;
                }
                $name = strtolower($match[1]);
                if (!array_key_exists($name, $attributes)) {
                    $attributes[$name] = $match[2] ?? $match[3] ?? $match[4];
                }
            }
        }

        return $attributes;
    }

    public static function hasAttribute($tag, $name)
    {
        $attributes = self::parseAttributes($tag);
        return array_key_exists(strtolower($name), $attributes);
    }

    public static function getAttribute($tag, $name)
    {
        $attributes = self::parseAttributes($tag);
        $key = strtolower($name);
        if (!array_key_exists($key, $attributes) || null === $attributes[$key]) {
            return null;
        }

        return html_entity_decode($attributes[$key], ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    private static function findClosingRawTextElement($content, $name, $offset)
    {
        $pattern = '/<\s*\/\s*' . preg_quote($name, '/') . '\s*>/i';
        if (!preg_match($pattern, $content, $matches, PREG_OFFSET_CAPTURE, $offset)) {
            return null;
        }

        $tagStart = $matches[0][1];
        return array($tagStart, $tagStart + strlen($matches[0][0]) - 1);
    }
}
