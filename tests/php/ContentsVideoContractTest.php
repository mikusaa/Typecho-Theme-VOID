<?php

if (!defined('__TYPECHO_ROOT_DIR__')) {
    define('__TYPECHO_ROOT_DIR__', dirname(__DIR__, 2));
}

require_once dirname(__DIR__, 2) . '/libs/Content/bootstrap.php';

class VideoContractParameter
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

class VideoContractWidget
{
    public $parameter;
    public $template;

    public function __construct($parameters = array(), $template = null)
    {
        $this->parameter = new VideoContractParameter($parameters);
        $this->template = $template;
    }
}

$failures = 0;

function videoAssertSame($expected, $actual, $message)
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

function videoAssertTrue($condition, $message)
{
    videoAssertSame(true, (bool) $condition, $message);
}

$noVideo = '<p>纯文本段落</p>';
videoAssertSame($noVideo, VOID_Content_Transform_Videos::transform($noVideo, false), '不含 video 标签的内容直接快路径返回');

$silentAutoplay = '<p><video src="https://static.himiku.com/video/clip.mp4" autoplay loop muted playsinline></video></p>';
$silentOutput = VOID_Content_Transform_Videos::transform($silentAutoplay, false);
videoAssertTrue(stripos($silentOutput, 'autoplay') === false, '无 controls 无声视频移除 autoplay');
videoAssertTrue(strpos($silentOutput, 'preload="none"') !== false, '无 controls 无声视频写入 preload="none"');
videoAssertTrue(strpos($silentOutput, 'controls') !== false, '无 controls 无声视频补齐无 JS 兜底 controls');
videoAssertTrue(strpos($silentOutput, 'data-void-video="gif"') !== false, '无 controls 无声视频标记为 gif 点击播放模式');
videoAssertTrue(strpos($silentOutput, 'loop muted playsinline') !== false, '保留原有 loop/muted/playsinline 属性');

$withoutPlaysInline = '<video src="https://example.test/a.mp4" preload="auto" muted></video>';
$withoutPlaysInlineOut = VOID_Content_Transform_Videos::transform($withoutPlaysInline, false);
videoAssertTrue(strpos($withoutPlaysInlineOut, 'preload="auto"') === false, '覆盖旧 preload="auto"');
videoAssertTrue(strpos($withoutPlaysInlineOut, 'preload="none"') !== false, '替换为 preload="none"');
videoAssertTrue(strpos($withoutPlaysInlineOut, 'playsinline') !== false, '无 controls 视频自动补齐 playsinline');

$controlledVideo = '<video src="https://example.test/full.mp4" autoplay preload="metadata" controls width="1280" height="720"></video>';
$controlledOutput = VOID_Content_Transform_Videos::transform($controlledVideo, false);
videoAssertTrue(stripos($controlledOutput, 'autoplay') === false, '带 controls 视频移除 autoplay');
videoAssertTrue(strpos($controlledOutput, 'preload="metadata"') === false, '带 controls 视频覆盖原有 preload="metadata"');
videoAssertTrue(strpos($controlledOutput, 'preload="none"') !== false, '带 controls 视频统一改为 preload="none"');
videoAssertTrue(strpos($controlledOutput, 'data-void-video="controls"') !== false, '带 controls 视频标记为 controls 模式');
videoAssertTrue(strpos($controlledOutput, 'width="1280" height="720"') !== false, '保留原有宽高属性');

$rawVideo = '<video src="https://example.test/bg.mp4" autoplay loop muted data-void-video-raw></video>';
videoAssertSame($rawVideo, VOID_Content_Transform_Videos::transform($rawVideo, false), '带 data-void-video-raw 的视频原样跳过');

$codeBlock = '<pre><code><video src="https://example.test/demo.mp4" autoplay></video></code></pre>';
videoAssertSame($codeBlock, VOID_Content_Transform_Videos::transform($codeBlock, false), '代码块中的 video 示例标签不被误改写');

$prefixedAttr = '<video src="https://example.test/a.mp4" data-autoplay="1" autoplay></video>';
$prefixedOut = VOID_Content_Transform_Videos::transform($prefixedAttr, false);
videoAssertTrue(strpos($prefixedOut, 'data-autoplay="1"') !== false, '不误删带自定义前缀的 data-autoplay 属性');
videoAssertTrue(preg_match('/\sautoplay(?=\s|=|>)/i', $prefixedOut) === 0, '精准清除独立 autoplay 属性');

$feedWidget = new VideoContractWidget(array('isFeed' => true));
$feedHtml = VOID_Content_Pipeline::contentEx($silentAutoplay, $feedWidget, null, array());
videoAssertTrue(stripos($feedHtml, 'autoplay') === false, 'Feed 输出移除 autoplay');
videoAssertTrue(strpos($feedHtml, 'preload="none"') !== false, 'Feed 输出保留 preload="none"');
videoAssertTrue(strpos($feedHtml, 'controls') !== false, 'Feed 输出包含 controls 便于阅读器点击播放');
videoAssertTrue(strpos($feedHtml, 'data-void-video') === false, 'Feed 输出不保留 data-void-video 主题属性');

if ($failures > 0) {
    exit(1);
}

echo "All video content contract tests passed.\n";
