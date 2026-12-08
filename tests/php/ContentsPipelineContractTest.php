<?php

if (!defined('__TYPECHO_ROOT_DIR__')) {
    define('__TYPECHO_ROOT_DIR__', dirname(__DIR__, 2));
}

define('VOID_EMOTE_MANIFEST_DIR', dirname(__DIR__) . '/fixtures/emotes/packs');

class Utils
{
    public static function indexTheme($path)
    {
        echo 'https://example.test/usr/themes/VOID' . $path;
    }
}

class Markdown
{
    public static $lastInput;

    public static function convert($text)
    {
        self::$lastInput = $text;
        return '<converted>' . $text . '</converted>';
    }
}

class PipelineContractParameter
{
    private $values;

    public function __construct($values)
    {
        $this->values = $values;
    }

    public function __get($name)
    {
        return array_key_exists($name, $this->values) ? $this->values[$name] : null;
    }
}

class PipelineContractWidget
{
    public $parameter;
    public $template;

    public function __construct($parameters, $template)
    {
        $this->parameter = new PipelineContractParameter($parameters);
        $this->template = $template;
    }
}

require_once dirname(__DIR__, 2) . '/libs/Contents.php';

$GLOBALS['VOIDSetting'] = array(
    'largePhotoSet' => false,
    'lazyload' => false,
    'parseFigcaption' => true
);
$failures = 0;

function pipelineAssertSame($expected, $actual, $message)
{
    global $failures;
    if ($expected === $actual) {
        echo "ok - {$message}\n";
        return;
    }

    ++$failures;
    echo "not ok - {$message}\n";
    echo '  expected: ' . var_export($expected, true) . "\n";
    echo '  actual:   ' . var_export($actual, true) . "\n";
}

function pipelineAssertOrdered($source, $needles, $message)
{
    $lastPosition = -1;
    foreach ($needles as $needle) {
        $position = strpos($source, $needle, $lastPosition + 1);
        if ($position === false || $position <= $lastPosition) {
            pipelineAssertSame(true, false, $message);
            return;
        }
        $lastPosition = $position;
    }
    pipelineAssertSame(true, true, $message);
}

$pipelineSource = file_get_contents(dirname(__DIR__, 2) . '/libs/Content/Pipeline.php');
pipelineAssertOrdered($pipelineSource, array(
    'Transform_Markdown::parseRuby($text)',
    'Transform_Images::transform(',
    'Transform_Emotes::transform($text)',
    'Transform_PhotoSets::transform(',
    'Transform_Alerts::transform($text)',
    'if ($isFeedContext)'
), 'contentEx 转换顺序固定为注音、图片、表情、图集、Alert、上下文收尾');
pipelineAssertOrdered($pipelineSource, array(
    'public static function excerptEx',
    'Transform_Markdown::parseRuby($text)',
    'Transform_Emotes::transform($text)',
    'Transform_Alerts::transform($text)',
    'Transform_PhotoSets::unwrap($text, true)',
    "preg_replace('/\\[(?:photos"
), 'excerptEx 转换顺序固定并在末尾移除图集');

$markdown = Contents::markdown("<!--markdown-->\n```c++\n[links][站点](https://example.test)+(cover.jpg)[/links]");
pipelineAssertSame(false, strpos(Markdown::$lastInput, '```c++') !== false, 'Markdown 转换前规范化代码语言别名');
pipelineAssertSame(true, strpos(Markdown::$lastInput, 'board-list link-list') !== false, '友链先渲染再进入 Markdown 转换');
pipelineAssertSame(true, strpos($markdown, '<converted>') === 0, 'facade 保留 Markdown Hook 返回值');

// Typecho 调用 markdown Hook 前已去掉 <!--markdown--> 标记
Markdown::$lastInput = null;
Contents::markdown("正文\n```c#\n");
pipelineAssertSame(true, is_string(Markdown::$lastInput) && strpos(Markdown::$lastInput, '```csharp') !== false, '不带标记的 Hook 输入同样规范化并转换');

Contents::markdown('[links][A&B](https://example.test/?a=1&b="x")+(thumb.jpg?x=1&y=2)[/links]');
pipelineAssertSame(
    true,
    strpos(Markdown::$lastInput, 'href="https://example.test/?a=1&amp;b=&quot;x&quot;"') !== false
        && strpos(Markdown::$lastInput, 'data-thumb="thumb.jpg?x=1&amp;y=2"') !== false,
    '友链 href 与 data-thumb 按属性上下文转义'
);
Contents::markdown('[links][站点](https://example.test/?a=1&amp;b=2)+(t.jpg)[/links]');
pipelineAssertSame(true, strpos(Markdown::$lastInput, 'href="https://example.test/?a=1&amp;b=2"') !== false, '已转义的实体不重复转义');
Contents::markdown("[links]\n[多行](https://example.test)+(t.jpg)\n[/links]");
pipelineAssertSame(
    "\n\n<div class=\"board-list link-list\"><a target=\"_blank\" href=\"https://example.test\" class=\"board-item link-item\"><div class=\"board-thumb\" data-thumb=\"t.jpg\"></div><div class=\"board-title\">多行</div></a></div>\n\n",
    Markdown::$lastInput,
    '多行 [links] 在单次匹配中展平并渲染'
);
Contents::markdown("<div class=\"board-list link-list\">\n[旧友链](https://example.test)+(t.jpg)\n</div>");
pipelineAssertSame(
    "\n\n<div class=\"board-list link-list\"><a target=\"_blank\" href=\"https://example.test\" class=\"board-item link-item\"><div class=\"board-thumb\" data-thumb=\"t.jpg\"></div><div class=\"board-title\">旧友链</div></a></div>\n\n",
    Markdown::$lastInput,
    '旧 board-list link-list 标记兼容展平并渲染'
);
Contents::markdown("```objective-c\n```c++\n```c#\n```f#\n```F#");
pipelineAssertSame("```objectivec\n```cpp\n```csharp\n```fsharp\n```Fsharp", Markdown::$lastInput, '全部五种代码块语言别名一次规范化');

$ordinary = new PipelineContractWidget(array(), 'post.php');
$combined = Contents::contentEx(
    '<h2>标题</h2>{{汉:han}}[photos]<img src="/a.jpg#vwid=2&vhei=1" alt="图 :@(高兴)">[/photos]',
    $ordinary,
    null
);
pipelineAssertSame(true, strpos($combined, '<h2 id="toc_') !== false, '非 Feed 最后生成标题锚点');
pipelineAssertSame(true, strpos($combined, '<ruby>汉') !== false, 'contentEx 解析注音');
pipelineAssertSame(true, strpos($combined, 'data-void-photo-count="1"') !== false, '图片先转换为 figure 再由 PhotoSets 计数');
pipelineAssertSame(true, strpos($combined, '<figcaption>图 <img class="biaoqing"') !== false, '图片图题生成后再解析表情文本');

$last = Contents::contentEx('应被忽略', $ordinary, '<p>来自 last</p>');
pipelineAssertSame('<p>来自 last</p>', $last, '非 null 的 last 继续覆盖 data');

$feed = new PipelineContractWidget(array('type' => 'feed'), 'post.php');
$longBody = str_repeat('<p>完整 Feed 正文</p>', 80) . '<!--more--><p>尾段</p>';
$feedOutput = Contents::contentEx($longBody, $feed, null);
pipelineAssertSame($longBody, $feedOutput, '完整 Feed 保留长正文、more 标记和尾段');
pipelineAssertSame(false, strpos($feedOutput, '阅读全文') !== false, '完整 Feed 不追加主题 CTA');

$excerpt = Contents::excerptEx(
    '<div data-void-photo-set><p>删除</p></div>{{字:zi}} :@(高兴)',
    null,
    null
);
pipelineAssertSame(false, strpos($excerpt, '删除') !== false, '摘要移除已渲染 PhotoSets 及内容');
pipelineAssertSame(true, strpos($excerpt, '<ruby>字') !== false, '摘要保留注音转换');
pipelineAssertSame(true, strpos($excerpt, 'class="biaoqing"') !== false, '摘要保留表情转换');
pipelineAssertSame('保留', Contents::excerptEx('保留[/photos]', null, null), '摘要移除孤立的 [/photos] 闭合标记');

pipelineAssertSame(
    '<ruby>汉<rp>(</rp><rt>han</rt><rp>)</rp></ruby>',
    Contents::parseRuby('{{汉:han}}'),
    '正常注音语法转换为 ruby 元素'
);
pipelineAssertSame(
    '<code>{{汉:han}}</code><pre>{{字:zi}}</pre><kbd>{{键:jian}}</kbd><samp>{{样:yang}}</samp><var>{{变:bian}}</var>',
    Contents::parseRuby('<code>{{汉:han}}</code><pre>{{字:zi}}</pre><kbd>{{键:jian}}</kbd><samp>{{样:yang}}</samp><var>{{变:bian}}</var>'),
    'parseRuby 跳过 code/pre/kbd/samp/var 受保护元素'
);
pipelineAssertSame(
    '<script>const x = "<code>{{汉:han}}";</script><style>.a{content:"{{字:zi}}"}</style><textarea>{{文:wen}}</textarea><title>{{题:ti}}</title><p><ruby>外<rp>(</rp><rt>wai</rt><rp>)</rp></ruby></p>',
    Contents::parseRuby('<script>const x = "<code>{{汉:han}}";</script><style>.a{content:"{{字:zi}}"}</style><textarea>{{文:wen}}</textarea><title>{{题:ti}}</title><p>{{外:wai}}</p>'),
    'parseRuby 跳过 raw-text 元素且不影响后续文本注音'
);
pipelineAssertSame(
    '<a title="{{汉:han}}"><ruby>字<rp>(</rp><rt>zi</rt><rp>)</rp></ruby></a>',
    Contents::parseRuby('<a title="{{汉:han}}">{{字:zi}}</a>'),
    'parseRuby 不改写 HTML 属性值'
);
pipelineAssertSame(
    '{{foo}} ... <ruby>bar<rp>(</rp><rt>baz</rt><rp>)</rp></ruby>',
    Contents::parseRuby('{{foo}} ... {{bar:baz}}'),
    'parseRuby 不跨花括号吞并前面的未闭合双花括号'
);
pipelineAssertSame(
    "{{foo\nbar:baz}}",
    Contents::parseRuby("{{foo\nbar:baz}}"),
    'parseRuby 不跨行匹配'
);
pipelineAssertSame(
    '<p>{{foo<span>bar:baz</span>}}</p>',
    Contents::parseRuby('<p>{{foo<span>bar:baz</span>}}</p>'),
    'parseRuby 不跨 HTML 标签匹配'
);
pipelineAssertSame(null, Contents::parseRuby(null), 'parseRuby 非字符串输入走快速路径原样返回');

$existingIdHeader = Contents::parseHeader('<h2 id="custom-id">已有锚点</h2><h3 class="sub">新增锚点</h3>');
pipelineAssertSame(
    true,
    strpos($existingIdHeader, '<h2 id="custom-id">已有锚点</h2>') !== false
        && preg_match('/<h3 class="sub" id="toc_\d+">新增锚点<\/h3>/', $existingIdHeader) === 1,
    'parseHeader 跳过已有 id 的标题并为无 id 标题生成锚点'
);
pipelineAssertSame(
    '<h2>错配标题</h3>',
    Contents::parseHeader('<h2>错配标题</h3>'),
    'parseHeader 只匹配同名闭合标签，不破坏错配标签'
);
$scriptHeading = Contents::parseHeader('<script>const h = "<h2>假标题</h2>";</script><code><h3>代码标题</h3></code><h2>真标题</h2>');
pipelineAssertSame(
    true,
    strpos($scriptHeading, '<script>const h = "<h2>假标题</h2>";</script><code><h3>代码标题</h3></code>') === 0
        && preg_match('/<h2 id="toc_\d+">真标题<\/h2>\z/', $scriptHeading) === 1,
    'parseHeader 跳过 raw-text 与代码块内的伪标题'
);

if ($failures > 0) {
    fwrite(STDERR, "{$failures} content pipeline contract test(s) failed.\n");
    exit(1);
}

echo "All content pipeline contract tests passed.\n";
