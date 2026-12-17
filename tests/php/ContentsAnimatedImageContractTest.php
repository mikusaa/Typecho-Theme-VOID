<?php

if (!defined('__TYPECHO_ROOT_DIR__')) {
    define('__TYPECHO_ROOT_DIR__', dirname(__DIR__, 2));
}

require_once dirname(__DIR__, 2) . '/libs/Content/bootstrap.php';

class AnimatedImageContractParameter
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

class AnimatedImageContractWidget
{
    public $parameter;
    public $template;

    public function __construct($parameters = array(), $template = null)
    {
        $this->parameter = new AnimatedImageContractParameter($parameters);
        $this->template = $template;
    }
}

$failures = 0;

function animAssertSame($expected, $actual, $message)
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

function animAssertTrue($condition, $message)
{
    animAssertSame(true, (bool) $condition, $message);
}

$settings = array(
    'lazyload' => true,
    'parseFigcaption' => true
);

// 1. Standard HTML (OneImg format): <img src="<poster>" data-animated-src="<animated>" width height alt>
$htmlInput = '<img src="https://static.himiku.com/2026/12/16/abc.poster.webp" data-animated-src="https://static.himiku.com/2026/12/16/abc.webp" width="924" height="518" alt="投币100元">';
$htmlOut = VOID_Content_Transform_Images::transform($htmlInput, false, false, $settings);
animAssertTrue(strpos($htmlOut, 'data-void-animated-image') !== false, '标准 HTML 动图输出 data-void-animated-image');
animAssertTrue(strpos($htmlOut, 'data-void-image-width="924" data-void-image-height="518"') !== false, '标准 HTML 动图读取 width/height 输出语义尺寸');
animAssertTrue(strpos($htmlOut, 'href="https://static.himiku.com/2026/12/16/abc.webp"') !== false, '标准 HTML 动图链接指向原动图');
animAssertTrue(strpos($htmlOut, 'src="https://static.himiku.com/2026/12/16/abc.poster.webp"') !== false, '标准 HTML 动图 img src 为首帧图');
animAssertTrue(strpos($htmlOut, 'data-void-animated-src="https://static.himiku.com/2026/12/16/abc.webp"') !== false, '标准 HTML 动图透传 data-void-animated-src');
animAssertTrue(strpos($htmlOut, 'data-void-poster-src="https://static.himiku.com/2026/12/16/abc.poster.webp"') !== false, '标准 HTML 动图记录 data-void-poster-src');
animAssertTrue(strpos($htmlOut, '<figcaption>投币100元</figcaption>') !== false, '标准 HTML 动图保留图题');

// 2. VOID Markdown fragment #vwid=&vhei=&vposter=<same-dir filename>
$mdSameDir = '<img src="https://static.himiku.com/2026/12/16/de9e0b40.webp#vwid=924&amp;vhei=518&amp;vposter=de9e0b40.poster.webp" alt="投币100元">';
$mdSameDirOut = VOID_Content_Transform_Images::transform($mdSameDir, false, false, $settings);
animAssertTrue(strpos($mdSameDirOut, 'data-void-animated-image') !== false, 'Markdown 同目录 vposter 识别为动图');
animAssertTrue(strpos($mdSameDirOut, 'data-void-image-width="924" data-void-image-height="518"') !== false, 'Markdown vposter 同时保留 vwid/vhei 尺寸');
animAssertTrue(strpos($mdSameDirOut, 'src="https://static.himiku.com/2026/12/16/de9e0b40.poster.webp"') !== false, 'Markdown 同目录 vposter 正确解析为同目录首帧 URL');
animAssertTrue(strpos($mdSameDirOut, 'href="https://static.himiku.com/2026/12/16/de9e0b40.webp#vwid=924&amp;vhei=518"') !== false, 'Markdown 动图链接剔除 vposter 参数');
animAssertTrue(strpos($mdSameDirOut, 'vposter=') === false, '输出中不残留 vposter 参数');

// 3. Any suffix & full HTTPS URL / root-relative path in vposter
$mdCustomPoster = '<img src="https://static.himiku.com/2026/12/16/clip.gif#vposter=custom-cover.jpg" alt="">';
$mdCustomPosterOut = VOID_Content_Transform_Images::transform($mdCustomPoster, false, false, $settings);
animAssertTrue(strpos($mdCustomPosterOut, 'src="https://static.himiku.com/2026/12/16/custom-cover.jpg"') !== false, 'vposter 不限制命名格式与后缀');
animAssertTrue(strpos($mdCustomPosterOut, 'href="https://static.himiku.com/2026/12/16/clip.gif"') !== false, '仅含 vposter 的 fragment 清理后不残留空 #');

$mdRootPoster = '<img src="/uploads/2026/clip.gif#vposter=/posters/clip.png" alt="">';
$mdRootPosterOut = VOID_Content_Transform_Images::transform($mdRootPoster, false, false, $settings);
animAssertTrue(strpos($mdRootPosterOut, 'src="/posters/clip.png"') !== false, 'vposter 支持站内根相对路径');
animAssertTrue(strpos($mdRootPosterOut, 'href="/uploads/2026/clip.gif"') !== false, '站内根路径动图 href 保留原动图');

$mdFullUrlPoster = '<img src="https://a.example/clip.gif#vposter=https%3A%2F%2Fb.example%2Fframe.avif" alt="">';
$mdFullUrlPosterOut = VOID_Content_Transform_Images::transform($mdFullUrlPoster, false, false, $settings);
animAssertTrue(strpos($mdFullUrlPosterOut, 'src="https://b.example/frame.avif"') !== false, 'vposter 支持完整外部 HTTPS URL');

// 3b. Shorthand #vposter and #vposter=1 derive same-directory <stem>.poster.webp
$mdShorthand = '<img src="https://static.himiku.com/2026/12/16/de9e0b40.webp#vwid=924&amp;vhei=518&amp;vposter" alt="投币100元">';
$mdShorthandOut = VOID_Content_Transform_Images::transform($mdShorthand, false, false, $settings);
animAssertTrue(strpos($mdShorthandOut, 'data-void-animated-image') !== false, '裸 &vposter 简写识别为动图');
animAssertTrue(strpos($mdShorthandOut, 'data-void-image-width="924" data-void-image-height="518"') !== false, '裸 &vposter 简写保留 vwid/vhei 尺寸');
animAssertTrue(strpos($mdShorthandOut, 'src="https://static.himiku.com/2026/12/16/de9e0b40.poster.webp"') !== false, '裸 &vposter 自动推导同目录 <stem>.poster.webp');
animAssertTrue(strpos($mdShorthandOut, 'href="https://static.himiku.com/2026/12/16/de9e0b40.webp#vwid=924&amp;vhei=518"') !== false, '裸 &vposter 输出链接剥离 vposter');
animAssertTrue(strpos($mdShorthandOut, 'vposter') === false, '裸 &vposter 输出中不残留 vposter');

$mdShorthandOne = '<img src="/uploads/2026/my.clip.gif#vposter=1" alt="">';
$mdShorthandOneOut = VOID_Content_Transform_Images::transform($mdShorthandOne, false, false, $settings);
animAssertTrue(strpos($mdShorthandOneOut, 'src="/uploads/2026/my.clip.poster.webp"') !== false, 'vposter=1 对站内根路径与多点文件名正确推导首帧');
animAssertTrue(strpos($mdShorthandOneOut, 'href="/uploads/2026/my.clip.gif"') !== false, '仅含 vposter=1 的 fragment 清理后不残留空 #');

// 4. Reject unsafe schemes, protocol-relative URLs, path traversal, identical URLs, and invalid shorthand targets
$unsafeInputs = array(
    '<img src="https://a.example/p.webp" data-animated-src="javascript:alert(1)" alt="">',
    '<img src="https://a.example/p.webp" data-animated-src="//evil.example/a.gif" alt="">',
    '<img src="https://a.example/p.webp" data-animated-src="https://a.example/p.webp" alt="">',
    '<img src="https://a.example/clip.gif#vposter=../../etc/passwd" alt="">',
    '<img src="https://a.example/clip.gif#vposter=javascript:alert(1)" alt="">',
    '<img src="https://a.example/clip.gif#vposter=//evil.example/a.webp" alt="">',
    '<img src="https://a.example/clip.gif#vposter=0" alt="">',
    '<img src="https://a.example/clip.gif#vposter=false" alt="">',
    '<img src="https://a.example/media/noext#vposter" alt="">',
    '<img src="https://a.example/clip.poster.webp#vposter" alt="">',
    '<img src="/uploads/../secret/clip.gif#vposter" alt="">',
    '<img src="https://a.example/vposter-guide.webp" alt="">'
);
foreach ($unsafeInputs as $index => $unsafe) {
    $out = VOID_Content_Transform_Images::transform($unsafe, false, false, $settings);
    animAssertTrue(strpos($out, 'data-void-animated-image') === false, "非法或相同首帧/动图输入 #{$index} 安全回退为普通图片");
}

// 5. Gallery mode preserves lazyload data-src = poster and data-void-animated-src = animated
$galleryOut = VOID_Content_Transform_Images::transform($htmlInput, false, true, $settings);
animAssertTrue(strpos($galleryOut, 'data-src="https://static.himiku.com/2026/12/16/abc.poster.webp"') !== false, 'Gallery 模式下延迟地址指向首帧静图');
animAssertTrue(strpos($galleryOut, 'data-void-animated-src="https://static.himiku.com/2026/12/16/abc.webp"') !== false, 'Gallery 模式下保留动图地址');

// 6. Feed context outputs direct animated image URL and strips data-* attributes
$feedWidget = new AnimatedImageContractWidget(array('isFeed' => true));
$feedHtml = VOID_Content_Pipeline::contentEx($htmlInput, $feedWidget, null, $settings);
animAssertTrue(strpos($feedHtml, 'src="https://static.himiku.com/2026/12/16/abc.webp"') !== false, 'Feed 输出标准 HTML 动图时直接使用原动图 URL');
animAssertTrue(strpos($feedHtml, 'data-void-animated') === false, 'Feed 输出不保留主题 data-* 属性');

$feedMd = VOID_Content_Pipeline::contentEx($mdSameDir, $feedWidget, null, $settings);
animAssertTrue(strpos($feedMd, 'src="https://static.himiku.com/2026/12/16/de9e0b40.webp#vwid=924&amp;vhei=518"') !== false, 'Feed 输出 Markdown 动图时直接使用原动图 URL');

$feedShorthand = VOID_Content_Pipeline::contentEx($mdShorthand, $feedWidget, null, $settings);
animAssertTrue(strpos($feedShorthand, 'src="https://static.himiku.com/2026/12/16/de9e0b40.webp#vwid=924&amp;vhei=518"') !== false, 'Feed 输出裸 &vposter 简写动图时直接使用原动图 URL');

if ($failures > 0) {
    exit(1);
}

echo "All animated image content contract tests passed.\n";
