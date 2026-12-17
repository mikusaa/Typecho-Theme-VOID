<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

/**
 * 评论提示语受限富文本格式化器。
 *
 * 在保持单段 <p> 容器与白名单安全边界的前提下，统一解析行内 Markdown 与受限 HTML：
 * - 换行：\n / \r\n / <br>
 * - 加粗：**...** / __...__ / <strong> / <b>
 * - 斜体：*...* / _..._ / <em> / <i>
 * - 删除线：~~...~~ / <del> / <s>
 * - 行内代码：`...` / <code>
 * - 安全链接：[text](url) / <https://...> / <a href="..." target="_blank|_self">
 */
class VOID_Content_Transform_CommentNotification
{
    private const ESCAPABLE_CHARS = '\\*_~`[]()<>';

    private const ALLOWED_TAGS = array(
        'a' => 'a',
        'b' => 'strong',
        'br' => 'br',
        'code' => 'code',
        'del' => 'del',
        'em' => 'em',
        'i' => 'em',
        's' => 'del',
        'strong' => 'strong'
    );

    public static function format($value)
    {
        if (!is_scalar($value)) {
            return '';
        }

        $source = str_replace(array("\r\n", "\r"), "\n", (string) $value);
        if (trim($source) === '') {
            return '';
        }

        return self::renderInline($source, false);
    }

    private static function renderInline($source, $inLink)
    {
        $length = strlen($source);
        $offset = 0;
        $output = '';
        $stack = array();

        while ($offset < $length) {
            if (self::hasOpenTag($stack, 'code')) {
                if (preg_match('/<\/code\s*>/i', $source, $matches, PREG_OFFSET_CAPTURE, $offset)) {
                    $closePos = $matches[0][1];
                    if ($closePos > $offset) {
                        $output .= self::formatText(substr($source, $offset, $closePos - $offset));
                    }
                    $last = count($stack) - 1;
                    if ($last >= 0 && $stack[$last]['source'] === 'code') {
                        array_pop($stack);
                        $output .= '</code>';
                    }
                    $offset = $closePos + strlen($matches[0][0]);
                } else {
                    $output .= self::formatText(substr($source, $offset));
                    $offset = $length;
                }
                continue;
            }

            $char = $source[$offset];

            if ($char === '\\') {
                if ($offset + 1 < $length && strpos(self::ESCAPABLE_CHARS, $source[$offset + 1]) !== false) {
                    $output .= Utils::escapeHtml($source[$offset + 1]);
                    $offset += 2;
                    continue;
                }
                $output .= '\\';
                $offset += 1;
                continue;
            }

            if ($char === '`') {
                $codeSpan = self::parseCodeSpanAt($source, $offset);
                if (is_array($codeSpan)) {
                    $output .= '<code>' . nl2br(Utils::escapeHtml($codeSpan['content']), false) . '</code>';
                    $offset = $codeSpan['nextOffset'];
                    continue;
                }
                $runLen = strspn($source, '`', $offset);
                $output .= str_repeat('`', $runLen);
                $offset += $runLen;
                continue;
            }

            if ($char === '<') {
                if (substr($source, $offset, 4) === '<!--') {
                    $commentEnd = strpos($source, '-->', $offset + 4);
                    if ($commentEnd !== false) {
                        $offset = $commentEnd + 3;
                        continue;
                    }
                }

                if (preg_match('/\G<(https?:\/\/[^\s<>]+)>/i', $source, $autoMatch, 0, $offset)) {
                    $safeAutoUrl = Utils::getSafeHttpUrl($autoMatch[1]);
                    if (null !== $safeAutoUrl) {
                        $escapedUrl = Utils::escapeHtml($safeAutoUrl);
                        if (!$inLink && !self::hasOpenTag($stack, 'a')) {
                            $output .= '<a href="' . $escapedUrl . '">' . $escapedUrl . '</a>';
                        } else {
                            $output .= $escapedUrl;
                        }
                        $offset += strlen($autoMatch[0]);
                        continue;
                    }
                }

                if (preg_match('/\G<(\/?)([a-z][a-z0-9]*)((?:[^>"\']|"[^"]*"|\'[^\']*\')*)>/is', $source, $tagMatch, 0, $offset)) {
                    $offset += strlen($tagMatch[0]);
                    $closing = $tagMatch[1] === '/';
                    $tag = strtolower($tagMatch[2]);
                    $attributes = $tagMatch[3];

                    if (!array_key_exists($tag, self::ALLOWED_TAGS)) {
                        continue;
                    }

                    if ($closing) {
                        $last = count($stack) - 1;
                        if ($last < 0 || $stack[$last]['source'] !== $tag) {
                            continue;
                        }

                        $entry = array_pop($stack);
                        if ($entry['output'] !== '') {
                            $output .= '</' . $entry['output'] . '>';
                        }
                        continue;
                    }

                    if ($tag === 'br') {
                        $output .= '<br>';
                        continue;
                    }

                    if ($tag === 'a') {
                        $linkOpen = self::formatLinkOpenTag($attributes);
                        if ($linkOpen !== '' && !$inLink && !self::hasOpenTag($stack, 'a')) {
                            $output .= $linkOpen;
                            $stack[] = array('source' => 'a', 'output' => 'a');
                        } else {
                            $stack[] = array('source' => 'a', 'output' => '');
                        }
                        continue;
                    }

                    $outputTag = self::ALLOWED_TAGS[$tag];
                    $output .= '<' . $outputTag . '>';
                    $stack[] = array('source' => $tag, 'output' => $outputTag);
                    continue;
                }

                $output .= '&lt;';
                $offset += 1;
                continue;
            }

            if ($char === '[') {
                $link = self::parseMarkdownLinkAt($source, $offset);
                if (is_array($link)) {
                    $renderedLabel = self::renderInline($link['label'], true);
                    $safeUrl = Utils::getSafeHttpUrl(self::decodeMarkdownEscapes($link['url']));
                    if (null !== $safeUrl && trim($renderedLabel) !== '' && !$inLink && !self::hasOpenTag($stack, 'a')) {
                        $output .= '<a href="' . Utils::escapeHtml($safeUrl) . '">' . $renderedLabel . '</a>';
                    } else {
                        $output .= $renderedLabel;
                    }
                    $offset = $link['nextOffset'];
                    continue;
                }
                $output .= '[';
                $offset += 1;
                continue;
            }

            if ($char === '*' || $char === '_' || $char === '~') {
                $runLen = strspn($source, $char, $offset);
                $emphasis = self::parseEmphasisAt($source, $offset, $char, $runLen);
                if (is_array($emphasis)) {
                    $innerHtml = self::renderInline(
                        $emphasis['content'],
                        $inLink || self::hasOpenTag($stack, 'a')
                    );
                    $output .= '<' . $emphasis['tag'] . '>' . $innerHtml . '</' . $emphasis['tag'] . '>';
                    $offset = $emphasis['nextOffset'];
                    continue;
                }
                $output .= str_repeat($char, $runLen);
                $offset += $runLen;
                continue;
            }

            $plainLen = strcspn($source, '\\`<[*_~', $offset);
            if ($plainLen === 0) {
                $plainLen = 1;
            }
            $output .= self::formatText(substr($source, $offset, $plainLen));
            $offset += $plainLen;
        }

        while (!empty($stack)) {
            $entry = array_pop($stack);
            if ($entry['output'] !== '') {
                $output .= '</' . $entry['output'] . '>';
            }
        }

        return $output;
    }

    private static function hasOpenTag($stack, $outputTag)
    {
        foreach ($stack as $entry) {
            if ($entry['output'] === $outputTag || $entry['source'] === $outputTag) {
                return true;
            }
        }
        return false;
    }

    private static function formatText($value)
    {
        $text = html_entity_decode((string) $value, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        return nl2br(Utils::escapeHtml($text), false);
    }

    private static function parseCodeSpanAt($source, $offset)
    {
        $length = strlen($source);
        $tickLen = strspn($source, '`', $offset);
        $searchPos = $offset + $tickLen;

        while ($searchPos < $length) {
            $found = strpos($source, '`', $searchPos);
            if ($found === false) {
                return null;
            }
            $runLen = strspn($source, '`', $found);
            if ($runLen === $tickLen) {
                $content = substr($source, $offset + $tickLen, $found - ($offset + $tickLen));
                if (strlen($content) >= 2
                    && $content[0] === ' '
                    && $content[strlen($content) - 1] === ' '
                    && trim($content, ' ') !== '') {
                    $content = substr($content, 1, -1);
                }
                return array(
                    'content' => $content,
                    'nextOffset' => $found + $tickLen
                );
            }
            $searchPos = $found + $runLen;
        }

        return null;
    }

    private static function parseMarkdownLinkAt($source, $offset)
    {
        $length = strlen($source);
        if ($offset >= $length || $source[$offset] !== '[') {
            return null;
        }

        $labelEnd = self::findLinkLabelEnd($source, $offset + 1);
        if ($labelEnd === false || $labelEnd + 1 >= $length || $source[$labelEnd + 1] !== '(') {
            return null;
        }

        $destination = self::parseLinkDestination($source, $labelEnd + 2);
        if (!is_array($destination)) {
            return null;
        }

        return array(
            'label' => substr($source, $offset + 1, $labelEnd - $offset - 1),
            'url' => $destination['url'],
            'nextOffset' => $destination['nextOffset']
        );
    }

    private static function findLinkLabelEnd($source, $offset)
    {
        $length = strlen($source);
        $depth = 1;

        while ($offset < $length) {
            $char = $source[$offset];
            if ($char === '\\') {
                $offset += 2;
                continue;
            }
            if ($char === '`') {
                $codeSpan = self::parseCodeSpanAt($source, $offset);
                $offset = is_array($codeSpan) ? $codeSpan['nextOffset'] : $offset + strspn($source, '`', $offset);
                continue;
            }
            if ($char === "\n") {
                return false;
            }
            if ($char === '[') {
                ++$depth;
            } elseif ($char === ']') {
                --$depth;
                if ($depth === 0) {
                    return $offset;
                }
            }
            ++$offset;
        }

        return false;
    }

    private static function parseLinkDestination($source, $offset)
    {
        $length = strlen($source);
        while ($offset < $length && ($source[$offset] === ' ' || $source[$offset] === "\t")) {
            ++$offset;
        }
        if ($offset >= $length || $source[$offset] === "\n") {
            return null;
        }

        if ($source[$offset] === '<') {
            $urlStart = $offset + 1;
            $pos = $urlStart;
            while ($pos < $length) {
                $char = $source[$pos];
                if ($char === '\\') {
                    $pos += 2;
                    continue;
                }
                if ($char === "\n" || $char === '<') {
                    return null;
                }
                if ($char === '>') {
                    $url = substr($source, $urlStart, $pos - $urlStart);
                    $afterUrl = $pos + 1;
                    $closeParen = self::skipOptionalLinkTitleAndClose($source, $afterUrl);
                    if ($closeParen === false) {
                        return null;
                    }
                    return array(
                        'url' => trim($url),
                        'nextOffset' => $closeParen + 1
                    );
                }
                ++$pos;
            }
            return null;
        }

        $urlStart = $offset;
        $pos = $offset;
        $parenDepth = 0;

        while ($pos < $length) {
            $char = $source[$pos];
            if ($char === '\\') {
                $pos += 2;
                continue;
            }
            if ($char === "\n") {
                return null;
            }
            if ($char === '(') {
                ++$parenDepth;
            } elseif ($char === ')') {
                if ($parenDepth === 0) {
                    $url = substr($source, $urlStart, $pos - $urlStart);
                    if ($url === '') {
                        return null;
                    }
                    return array(
                        'url' => $url,
                        'nextOffset' => $pos + 1
                    );
                }
                --$parenDepth;
            } elseif ($char === ' ' || $char === "\t") {
                if ($parenDepth > 0) {
                    return null;
                }
                $url = substr($source, $urlStart, $pos - $urlStart);
                if ($url === '') {
                    return null;
                }
                $closeParen = self::skipOptionalLinkTitleAndClose($source, $pos);
                if ($closeParen === false) {
                    return null;
                }
                return array(
                    'url' => $url,
                    'nextOffset' => $closeParen + 1
                );
            }
            ++$pos;
        }

        return null;
    }

    private static function skipOptionalLinkTitleAndClose($source, $offset)
    {
        $length = strlen($source);
        while ($offset < $length && ($source[$offset] === ' ' || $source[$offset] === "\t")) {
            ++$offset;
        }
        if ($offset >= $length) {
            return false;
        }
        if ($source[$offset] === ')') {
            return $offset;
        }

        $quote = $source[$offset];
        if ($quote !== '"' && $quote !== "'") {
            return false;
        }

        ++$offset;
        while ($offset < $length) {
            $char = $source[$offset];
            if ($char === '\\') {
                $offset += 2;
                continue;
            }
            if ($char === "\n") {
                return false;
            }
            if ($char === $quote) {
                ++$offset;
                while ($offset < $length && ($source[$offset] === ' ' || $source[$offset] === "\t")) {
                    ++$offset;
                }
                return ($offset < $length && $source[$offset] === ')') ? $offset : false;
            }
            ++$offset;
        }

        return false;
    }

    private static function parseEmphasisAt($source, $offset, $char, $runLen)
    {
        if ($char === '~') {
            if ($runLen !== 2) {
                return null;
            }
            return self::matchEmphasisDelimiter($source, $offset, '~~', 'del', false);
        }

        if ($runLen > 3) {
            return null;
        }

        $requireWordBoundary = $char === '_';
        if ($requireWordBoundary && self::isWordCharBefore($source, $offset)) {
            return null;
        }

        if ($runLen === 2) {
            return self::matchEmphasisDelimiter($source, $offset, $char . $char, 'strong', $requireWordBoundary);
        }

        if ($runLen === 3) {
            $strongMatch = self::matchEmphasisDelimiter($source, $offset, $char . $char, 'strong', $requireWordBoundary);
            if (is_array($strongMatch)) {
                return $strongMatch;
            }
            return self::matchEmphasisDelimiter($source, $offset, $char, 'em', $requireWordBoundary);
        }

        return self::matchEmphasisDelimiter($source, $offset, $char, 'em', $requireWordBoundary);
    }

    private static function matchEmphasisDelimiter($source, $offset, $delim, $tag, $requireWordBoundary)
    {
        $length = strlen($source);
        $delimLen = strlen($delim);
        $contentStart = $offset + $delimLen;
        if ($contentStart >= $length || self::isWhitespaceAt($source, $contentStart)) {
            return null;
        }

        $closePos = self::findEmphasisClose($source, $contentStart, $delim, $requireWordBoundary);
        if ($closePos === false || $closePos <= $contentStart) {
            return null;
        }

        return array(
            'tag' => $tag,
            'content' => substr($source, $contentStart, $closePos - $contentStart),
            'nextOffset' => $closePos + $delimLen
        );
    }

    private static function findEmphasisClose($source, $offset, $delim, $requireWordBoundary)
    {
        $length = strlen($source);
        $char = $delim[0];
        $delimLen = strlen($delim);
        $pos = $offset;

        while ($pos < $length) {
            $current = $source[$pos];

            if ($current === '\\') {
                $pos += 2;
                continue;
            }

            if ($current === '`') {
                $codeSpan = self::parseCodeSpanAt($source, $pos);
                $pos = is_array($codeSpan) ? $codeSpan['nextOffset'] : $pos + strspn($source, '`', $pos);
                continue;
            }

            if ($current === '<') {
                if (substr($source, $pos, 4) === '<!--') {
                    $commentEnd = strpos($source, '-->', $pos + 4);
                    if ($commentEnd !== false) {
                        $pos = $commentEnd + 3;
                        continue;
                    }
                }
                if (preg_match('/\G<(?:https?:\/\/[^\s<>]+|\/?[a-z][a-z0-9]*(?:[^>"\']|"[^"]*"|\'[^\']*\')*)>/is', $source, $tagMatch, 0, $pos)) {
                    $pos += strlen($tagMatch[0]);
                    continue;
                }
                ++$pos;
                continue;
            }

            if ($current === '[') {
                $link = self::parseMarkdownLinkAt($source, $pos);
                if (is_array($link)) {
                    $pos = $link['nextOffset'];
                    continue;
                }
                ++$pos;
                continue;
            }

            if ($current === $char) {
                $runLen = strspn($source, $char, $pos);
                $candidate = null;

                if ($delimLen === 2) {
                    if ($runLen >= 2) {
                        $candidate = $pos + $runLen - 2;
                    }
                } else {
                    if ($runLen === 1 || $runLen === 3) {
                        $candidate = $pos + $runLen - 1;
                    }
                }

                if ($candidate !== null
                    && $candidate > $offset
                    && !self::isWhitespaceBefore($source, $candidate)
                    && (!$requireWordBoundary || !self::isWordCharAt($source, $candidate + $delimLen))) {
                    return $candidate;
                }

                $pos += $runLen;
                continue;
            }

            ++$pos;
        }

        return false;
    }

    private static function isWhitespaceAt($source, $offset)
    {
        if ($offset < 0 || $offset >= strlen($source)) {
            return false;
        }
        return preg_match('/\G\s/u', $source, $matches, 0, $offset) === 1;
    }

    private static function isWhitespaceBefore($source, $offset)
    {
        if ($offset <= 0) {
            return false;
        }
        return preg_match('/\s$/u', substr($source, 0, $offset)) === 1;
    }

    private static function isWordCharBefore($source, $offset)
    {
        if ($offset <= 0) {
            return false;
        }
        return preg_match('/[A-Za-z0-9]$/', substr($source, 0, $offset)) === 1;
    }

    private static function isWordCharAt($source, $offset)
    {
        if ($offset < 0 || $offset >= strlen($source)) {
            return false;
        }
        return preg_match('/\G[A-Za-z0-9]/', $source, $matches, 0, $offset) === 1;
    }

    private static function decodeMarkdownEscapes($text)
    {
        return preg_replace('/\\\\([' . preg_quote(self::ESCAPABLE_CHARS, '/') . '])/', '$1', (string) $text);
    }

    private static function formatLinkOpenTag($source)
    {
        $attributes = array();
        if (preg_match_all(
            '/(?:^|\s+)([a-z][a-z0-9:-]*)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'=<>\x60]+))/i',
            (string) $source,
            $matches,
            PREG_SET_ORDER
        )) {
            foreach ($matches as $match) {
                $name = strtolower($match[1]);
                if (array_key_exists($name, $attributes)) {
                    continue;
                }

                if (isset($match[2]) && $match[2] !== '') {
                    $attributes[$name] = $match[2];
                } elseif (isset($match[3]) && $match[3] !== '') {
                    $attributes[$name] = $match[3];
                } else {
                    $attributes[$name] = isset($match[4]) ? $match[4] : '';
                }
            }
        }

        if (!array_key_exists('href', $attributes)) {
            return '';
        }

        $url = Utils::getSafeHttpUrl($attributes['href']);
        if (null === $url) {
            return '';
        }

        $output = '<a href="' . Utils::escapeHtml($url) . '"';
        if (isset($attributes['target'])) {
            $target = strtolower(trim(html_entity_decode(
                $attributes['target'],
                ENT_QUOTES | ENT_HTML5,
                'UTF-8'
            )));
            if ($target === '_blank') {
                $output .= ' target="_blank" rel="noopener noreferrer"';
            } elseif ($target === '_self') {
                $output .= ' target="_self"';
            }
        }

        return $output . '>';
    }
}
