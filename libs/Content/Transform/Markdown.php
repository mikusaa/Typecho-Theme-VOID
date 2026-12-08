<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

class VOID_Content_Transform_Markdown
{
    private const CODE_FENCE_ALIASES = array(
        '```objective-c' => '```objectivec',
        '```c++' => '```cpp',
        '```c#' => '```csharp',
        '```f#' => '```fsharp',
        '```F#' => '```Fsharp'
    );

    public static function transform($text)
    {
        if (!is_string($text) || $text === '') {
            return $text;
        }

        if (strpos($text, '<div class="board-list link-list">') !== false) {
            $text = preg_replace_callback(
                '/<div class="board-list link-list">(.*?)<\/div>/s',
                array(__CLASS__, 'flattenBoard'),
                $text
            );
        }

        if (strpos($text, '[links') !== false) {
            $text = preg_replace_callback(
                '/\[links.*?\](.*?)\[\/links\]/s',
                array(__CLASS__, 'renderBoard'),
                $text
            );
        }

        // Typecho 只对 Markdown 内容调用该 Hook，且传入前已去掉 <!--markdown--> 标记。
        if (strpos($text, '```') !== false) {
            $text = strtr($text, self::CODE_FENCE_ALIASES);
        }

        return Markdown::convert($text);
    }

    public static function flattenBoard($matches)
    {
        $text = str_replace(array("\r\n", "\r", "\n"), "", $matches[1]);
        return '[links]' . $text . '[/links]';
    }

    public static function renderBoard($matches)
    {
        $body = str_replace(array("\r\n", "\r", "\n"), '', $matches[1]);
        $pattern = '/\[(.*?)\]\((.*?)\)\+\((.*?)\)/s';
        $boards = trim(preg_replace_callback($pattern, array(__CLASS__, 'renderBoardItem'), $body));

        return "\n\n<div class=\"board-list link-list\">" . $boards . "</div>\n\n";
    }

    public static function renderBoardItem($matches)
    {
        $href = htmlspecialchars($matches[2], ENT_QUOTES, 'UTF-8', false);
        $thumb = htmlspecialchars($matches[3], ENT_QUOTES, 'UTF-8', false);
        return '<a target="_blank" href="' . $href . '" class="board-item link-item"><div class="board-thumb" data-thumb="'
            . $thumb . '"></div><div class="board-title">' . $matches[1] . '</div></a>';
    }

    private const RUBY_SKIP_TAGS = array(
        'code' => true,
        'pre' => true,
        'kbd' => true,
        'samp' => true,
        'var' => true
    );

    public static function parseRuby($string)
    {
        if (!is_string($string) || strpos($string, '{{') === false) {
            return $string;
        }

        return VOID_Content_HtmlScanner::scan(
            $string,
            static fn ($text) => self::replaceRubyInText($text),
            static function ($tag, $tagInfo, $source, $tagStart, $tagEnd) {
                if (null !== $tagInfo && !$tagInfo['closing'] && !$tagInfo['selfClosing']
                    && isset(self::RUBY_SKIP_TAGS[$tagInfo['name']])) {
                    $closing = VOID_Content_HtmlScanner::findClosingElement($source, $tagInfo['name'], $tagEnd + 1);
                    $end = null === $closing ? strlen($source) : $closing[1] + 1;
                    return array(substr($source, $tagStart, $end - $tagStart), $end);
                }
                return null;
            }
        );
    }

    private static function replaceRubyInText($text)
    {
        if ($text === '' || strpos($text, '{{') === false) {
            return $text;
        }

        return preg_replace(
            '/\{\{([^{}\r\n:]+):([^{}\r\n]+)\}\}/u',
            '<ruby>$1<rp>(</rp><rt>$2</rt><rp>)</rp></ruby>',
            $text
        );
    }
}
