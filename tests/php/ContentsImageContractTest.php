<?php

if (!defined('__TYPECHO_ROOT_DIR__')) {
    define('__TYPECHO_ROOT_DIR__', dirname(__DIR__, 2));
}

class ImageContractOptions
{
    public $lazyload = '0';
}

class Helper
{
    public static $options;

    public static function options()
    {
        return self::$options;
    }
}

class ImageContractParameter
{
    private $values;

    public function __construct($values)
    {
        $this->values = $values;
    }

    public function __get($name)
    {
        return isset($this->values[$name]) ? $this->values[$name] : null;
    }
}

class ImageContractWidget
{
    public $parameter;
    public $template;

    public function __construct($values, $template = null)
    {
        $this->parameter = new ImageContractParameter($values);
        $this->template = $template;
    }
}

Helper::$options = new ImageContractOptions();

require_once dirname(__DIR__, 2) . '/libs/Contents.php';

$failures = 0;

function assertImageSame($expected, $actual, $message)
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

function assertImageContains($needle, $actual, $message)
{
    global $failures;
    if (strpos($actual, $needle) !== false) {
        echo "ok - {$message}\n";
        return;
    }

    ++$failures;
    echo "not ok - {$message}\n";
    echo '  missing: ' . var_export($needle, true) . "\n";
    echo '  actual:  ' . var_export($actual, true) . "\n";
}

function assertImageNotContains($needle, $actual, $message)
{
    global $failures;
    if (strpos($actual, $needle) === false) {
        echo "ok - {$message}\n";
        return;
    }

    ++$failures;
    echo "not ok - {$message}\n";
    echo '  unexpected: ' . var_export($needle, true) . "\n";
    echo '  actual:     ' . var_export($actual, true) . "\n";
}

function resetImageSettings()
{
    $GLOBALS['VOIDSetting'] = array(
        'lazyload' => false,
        'largePhotoSet' => false,
        'parseFigcaption' => true
    );
}

resetImageSettings();
$semantic = Contents::parseImages(
    '<p><img alt="海边 &quot;日落&quot; &lt;i&gt;" src="https://img.example/a.jpg#vwid=1920&amp;vhei=1080"></p>'
);
assertImageContains(
    '<figure data-void-image-item data-void-image-width="1920" data-void-image-height="1080" style="--void-image-ratio: 1.7778">',
    $semantic,
    '完整保存尺寸输出主题语义和比例'
);
assertImageContains(
    '<a class="void-image-link" data-void-image-zoom no-pjax href="https://img.example/a.jpg#vwid=1920&amp;vhei=1080">',
    $semantic,
    '正文图片保留真实链接和无 PJAX 降级'
);
assertImageContains(
    '<img data-void-image-content width="1920" height="1080" alt="海边 &quot;日落&quot; &lt;i&gt;" src="https://img.example/a.jpg#vwid=1920&amp;vhei=1080" decoding="async">',
    $semantic,
    '真实图片输出尺寸、转义属性和异步解码'
);
assertImageContains(
    '<figcaption>海边 &quot;日落&quot; &lt;i&gt;</figcaption>',
    $semantic,
    'Caption 作为纯文本安全输出'
);
assertImageNotContains('data-fancybox', $semantic, '正文图片不再输出 Fancybox 属性');
assertImageNotContains('data-caption', $semantic, '正文图片不再输出 Fancybox Caption 属性');

$manualDisplaySize = Contents::parseImages(
    '<img alt="手动小图" src="/small.jpg#vwid=150&vhei=145">'
);
assertImageContains(
    '<figure data-void-image-item data-void-image-width="150" data-void-image-height="145" style="--void-image-ratio: 1.0345">',
    $manualDisplaySize,
    '手动尺寸作为正文显示和加载前占位语义输出'
);
assertImageContains(
    '<a class="void-image-link" data-void-image-zoom no-pjax href="/small.jpg#vwid=150&amp;vhei=145">'
        . '<img data-void-image-content width="150" height="145" alt="手动小图" src="/small.jpg#vwid=150&amp;vhei=145" decoding="async">',
    $manualDisplaySize,
    '手动小图保留显示尺寸且链接继续指向原始资源'
);

foreach (array(
    'https://img.example/a.jpg#vwid=1920',
    'https://img.example/a.jpg#vwid=1920&vhei=0',
    'https://img.example/a.jpg#vwid=abc&vhei=1080',
    'https://img.example/a.jpg#vwid=1920x&vhei=1080',
    'https://img.example/a.jpg#vwid=100001&vhei=1080',
    'https://img.example/a.jpg#vwid=9999999&vhei=1080'
) as $invalidDimensionSrc) {
    $invalidDimensions = Contents::parseImages('<img src="' . $invalidDimensionSrc . '" alt="x">');
    assertImageNotContains('data-void-image-width=', $invalidDimensions, '残缺或非法尺寸不输出语义宽度');
    assertImageNotContains(' width="', $invalidDimensions, '残缺或非法尺寸不伪造图片宽度');
}

resetImageSettings();
$GLOBALS['VOIDSetting']['lazyload'] = true;
$nativeLazy = Contents::parseImages(
    '<img src="https://cdn.example/a.jpg#vwid=800&vhei=1200" alt="竖图">'
);
assertImageContains(
    '<img data-void-image-content width="800" height="1200" alt="竖图" loading="lazy" src="https://cdn.example/a.jpg#vwid=800&amp;vhei=1200" decoding="async">',
    $nativeLazy,
    '普通正文使用浏览器原生懒加载并保留真实 src'
);
assertImageNotContains('data-src=', $nativeLazy, '原生懒加载不再依赖主题 data-src');
assertImageNotContains('class="lazyload', $nativeLazy, '原生懒加载不再依赖主题显隐 class');
assertImageNotContains('lazyload-container', $nativeLazy, '原生懒加载不再输出脚本占位容器');

$galleryWidget = new ImageContractWidget(array(), 'Gallery.php');
$galleryLazy = Contents::contentEx(
    '<img src="/gallery-later.jpg#vwid=1200&vhei=800" alt="相册图片">',
    $galleryWidget,
    null
);
assertImageContains('class="lazyload"', $galleryLazy, 'Gallery 强制使用可由分批展示控制的脚本懒加载');
assertImageContains('data-src="/gallery-later.jpg#vwid=1200&amp;vhei=800"', $galleryLazy, 'Gallery 保留延迟图片地址');
assertImageContains('src=""', $galleryLazy, 'Gallery 折叠前不输出可提前请求的真实 src');
assertImageContains('lazyload-container', $galleryLazy, 'Gallery 保留脚本加载占位容器');

$ordinaryWidget = new ImageContractWidget(array(), 'page.php');
$ordinaryNativeLazy = Contents::contentEx(
    '<img src="/ordinary.jpg#vwid=1200&vhei=800" alt="普通正文图片">',
    $ordinaryWidget,
    null
);
assertImageContains('loading="lazy" src="/ordinary.jpg#vwid=1200&amp;vhei=800"', $ordinaryNativeLazy, '普通页面正文使用原生懒加载');
assertImageNotContains('data-src=', $ordinaryNativeLazy, '普通页面正文不进入 Gallery 脚本加载器');

$photoSetNativeLazy = Contents::contentEx(
    '[photos]<img src="/photos.jpg#vwid=900&vhei=600" alt="普通图集">[/photos]',
    $ordinaryWidget,
    null
);
assertImageContains('class="photos"', $photoSetNativeLazy, '[photos] 继续输出普通图集结构');
assertImageContains('loading="lazy" src="/photos.jpg#vwid=900&amp;vhei=600"', $photoSetNativeLazy, '[photos] 图片使用原生懒加载');
assertImageNotContains('data-src=', $photoSetNativeLazy, '[photos] 不进入 Gallery 脚本加载器');

resetImageSettings();
$galleryDirect = Contents::contentEx(
    '<img src="/gallery-direct.jpg#vwid=1200&vhei=800" alt="直接加载相册">',
    $galleryWidget,
    null
);
assertImageContains('src="/gallery-direct.jpg#vwid=1200&amp;vhei=800"', $galleryDirect, '关闭总开关后 Gallery 直接输出真实 src');
assertImageNotContains('loading="lazy"', $galleryDirect, '关闭总开关后 Gallery 不输出原生懒加载');
assertImageNotContains('data-src=', $galleryDirect, '关闭总开关后 Gallery 不进入脚本懒加载');
assertImageNotContains('class="lazyload', $galleryDirect, '关闭总开关后 Gallery 不输出脚本显隐 class');

resetImageSettings();
$GLOBALS['VOIDSetting']['lazyload'] = true;
$feed = Contents::parseImages('<img src="/feed.jpg#vwid=640&vhei=480" alt="Feed 图">', true);
assertImageSame(
    '<figure><img src="/feed.jpg#vwid=640&amp;vhei=480" alt="Feed 图" width="640" height="480" decoding="async"><figcaption>Feed 图</figcaption></figure>',
    $feed,
    'Feed 只输出静态 figure、真实图片和 Caption'
);
assertImageNotContains('<a ', $feed, 'Feed 图片不输出链接');
assertImageNotContains('data-void-', $feed, 'Feed 图片不输出主题交互属性');

resetImageSettings();
$GLOBALS['VOIDSetting']['parseFigcaption'] = false;
$captionDisabled = Contents::parseImages('<img src="/plain.jpg" alt="不显示">');
assertImageNotContains('<figcaption>', $captionDisabled, '关闭 Caption 设置后不输出图题');

resetImageSettings();
$withoutAlt = Contents::parseImages("<img title='保留解析' src='/no-alt.jpg'>");
assertImageContains('alt=""', $withoutAlt, '缺少 alt 的正文图片仍安全解析为空文本');
assertImageNotContains('<figcaption>', $withoutAlt, '缺少 alt 时不输出空 Caption');

$protected = Contents::parseImages('<code><img src="/code.jpg" alt="code"></code><img src="/body.jpg" alt="body">');
assertImageContains('<code><img src="/code.jpg" alt="code"></code>', $protected, '代码区域内的图片标签保持原文');
assertImageSame(1, substr_count($protected, 'data-void-image-item'), '代码区域外图片仍正常解析');

$scriptProtected = Contents::parseImages('<script>const html = "<code><img src=\\"/fake.jpg\\">";</script><img src="/after-script.jpg" alt="后图">');
assertImageContains('<script>const html = "<code><img src=\\"/fake.jpg\\">";</script>', $scriptProtected, 'script 内的伪 code 和 img 标签原样保留');
assertImageContains('src="/after-script.jpg"', $scriptProtected, 'script 内伪 code 标签不污染后续图片解析');
assertImageSame(1, substr_count($scriptProtected, 'data-void-image-item'), '只解析 script 之后的真实图片');

resetImageSettings();
$GLOBALS['VOIDSetting']['lazyload'] = true;
$oneFigure = Contents::parseImages('<img src="/one.jpg#vwid=900&vhei=600" alt="一张">');
$singleSet = Contents::parsePhotoSet('[photos]' . $oneFigure . '[/photos]');
assertImageContains(
    '<div class="photos" data-void-photo-set data-void-photo-count="1" data-void-photo-layout="single">',
    $singleSet,
    '单张 photos 输出独立 single 布局契约'
);
assertImageNotContains('tabindex=', $singleSet, '单图不伪装成可滚动区域');

$twoCaptionedFigures = $oneFigure . Contents::parseImages('<img src="/two.jpg#vwid=600&vhei=900" alt="二张">');
$captionedRowsSet = Contents::parsePhotoSet('[photos]' . $twoCaptionedFigures . '[/photos]');
assertImageContains('data-void-photo-count="2" data-void-photo-layout="rows"', $captionedRowsSet, '含图注的多图集自动分类为 rows');
assertImageNotContains('data-void-photo-grid=', $captionedRowsSet, 'rows 布局不附加网格变体属性');
assertImageNotContains('tabindex=', $captionedRowsSet, '图集容器不再伪装成横向滚动区域');
assertImageNotContains('role="region"', $captionedRowsSet, '图集容器不再输出横向图片集 region 语义');

$threePlainFigures = Contents::parseImages(
    '<img src="/p1.jpg#vwid=900&vhei=1200" alt="">'
    . '<img src="/p2.jpg#vwid=1600&vhei=900" alt="">'
    . '<img src="/p3.jpg#vwid=1200&vhei=900" alt="">'
);
$gridThreeLeft = Contents::parsePhotoSet('[photos]' . $threePlainFigures . '[/photos]');
assertImageContains('data-void-photo-count="3" data-void-photo-layout="grid"', $gridThreeLeft, '无图注常规比例多图分类为 grid');
assertImageContains('data-void-photo-grid="3-left"', $gridThreeLeft, '首图竖屏后两图横屏时预标为 3-left');

$threeWideFirst = Contents::parseImages(
    '<img src="/w1.jpg#vwid=1920&vhei=1080" alt="">'
    . '<img src="/w2.jpg#vwid=1200&vhei=900" alt="">'
    . '<img src="/w3.jpg#vwid=1200&vhei=900" alt="">'
);
$gridThreeTop = Contents::parsePhotoSet('[photos]' . $threeWideFirst . '[/photos]');
assertImageContains('data-void-photo-grid="3-top"', $gridThreeTop, '首图宽屏时预标为 3-top');

$threeRightFirst = Contents::parseImages(
    '<img src="/r1.jpg#vwid=1200&vhei=900" alt="">'
    . '<img src="/r2.jpg#vwid=1200&vhei=900" alt="">'
    . '<img src="/r3.jpg#vwid=900&vhei=1200" alt="">'
);
$gridThreeRight = Contents::parsePhotoSet('[photos]' . $threeRightFirst . '[/photos]');
assertImageContains('data-void-photo-grid="3-right"', $gridThreeRight, '末图竖屏前两图横屏时预标为 3-right');

$threePortraits = Contents::parseImages(
    '<img src="/v1.jpg#vwid=900&vhei=1200" alt="">'
    . '<img src="/v2.jpg#vwid=900&vhei=1200" alt="">'
    . '<img src="/v3.jpg#vwid=900&vhei=1200" alt="">'
);
$gridThreeCols = Contents::parsePhotoSet('[photos]' . $threePortraits . '[/photos]');
assertImageContains('data-void-photo-grid="3-cols"', $gridThreeCols, '三张常规竖图预标为 3-cols');

$tallScreenshots = Contents::parseImages(
    '<img src="/shot1.jpg#vwid=1220&vhei=2712" alt="">'
    . '<img src="/shot2.jpg#vwid=1220&vhei=2712" alt="">'
    . '<img src="/shot3.jpg#vwid=1220&vhei=2712" alt="">'
);
$tallRowsSet = Contents::parsePhotoSet('[photos]' . $tallScreenshots . '[/photos]');
assertImageContains('data-void-photo-count="3" data-void-photo-layout="rows"', $tallRowsSet, '无图注但含长竖屏截图的图集自动分类为 rows');

$GLOBALS['VOIDSetting']['parseFigcaption'] = false;
$plainWithAlt = Contents::parseImages(
    '<img src="/a1.jpg#vwid=1600&vhei=900" alt="隐藏图题">'
    . '<img src="/a2.jpg#vwid=1600&vhei=900" alt="隐藏图题二">'
);
$captionOffGrid = Contents::parsePhotoSet('[photos]' . $plainWithAlt . '[/photos]');
assertImageContains('data-void-photo-layout="grid"', $captionOffGrid, '关闭 parseFigcaption 后常规配图进入 grid');
assertImageContains('data-void-photo-grid="2-wide"', $captionOffGrid, '双宽屏配图预标为 2-wide');
resetImageSettings();
$GLOBALS['VOIDSetting']['lazyload'] = true;

$nearMatchFigures = $oneFigure
    . '<figure data-void-image-item-extra><img src="/extra.jpg"></figure>'
    . '<figure title="data-void-image-item"><img src="/title.jpg"></figure>';
$nearMatchSet = Contents::parsePhotoSet('[photos]' . $nearMatchFigures . '[/photos]');
assertImageContains('data-void-photo-count="1" data-void-photo-layout="single"', $nearMatchSet, '图片计数只识别精确语义属性');

$GLOBALS['VOIDSetting']['largePhotoSet'] = true;
$largeSet = Contents::parsePhotoSet('[photos]' . $twoCaptionedFigures . '[/photos]');
assertImageContains('<div class="photos large"', $largeSet, 'largePhotoSet 继续控制桌面加宽 class');

$GLOBALS['VOIDSetting']['largePhotoSet'] = false;
$multipleSets = Contents::parsePhotoSet('[photos]' . $oneFigure . '[/photos][photos mode="story"]' . $threePlainFigures . '[/photos]');
assertImageSame(2, substr_count($multipleSets, 'data-void-photo-set'), '多个 photos shortcode 保持彼此隔离');
assertImageContains('data-void-photo-layout="single"', $multipleSets, '多个 photos 中保留单图分类');
assertImageContains('data-void-photo-layout="grid"', $multipleSets, '多个 photos 中保留网格分类');
assertImageNotContains('data-void-photo-layout="strip"', $multipleSets, '不再输出退役的 strip 布局');

resetImageSettings();
$feedSource = '[photos]<img src="/feed-one.jpg#vwid=640&vhei=480" alt="Feed 一"><img src="/feed-two.jpg#vwid=800&vhei=600" alt="Feed 二">[/photos]';
$feedWidget = new ImageContractWidget(array('type' => 'feed'));
$feedSet = Contents::contentEx($feedSource, $feedWidget, null);
assertImageSame(2, substr_count($feedSet, '<figure><img '), 'Feed 展开 photos 后保留静态图片');
assertImageNotContains('class="photos', $feedSet, 'Feed 不保留 photos 包装');
assertImageNotContains('data-void-', $feedSet, 'Feed photos 不泄漏主题交互属性');
assertImageNotContains('<a ', $feedSet, 'Feed photos 图片不输出原图链接');

$legacyFeedWidget = new ImageContractWidget(array('isFeed' => true));
$legacyFeed = Contents::contentEx(
    '<div class="photos"><figure><div class="nested">嵌套</div></figure></div><p>保留</p>',
    $legacyFeedWidget,
    null
);
assertImageContains('<figure><div>嵌套</div></figure><p>保留</p>', $legacyFeed, 'isFeed 信号独立生效且嵌套 div 不截断照片集解包');

$feedNearMatches = Contents::contentEx(
    '<div class="photos-grid">网格</div><div data-class="photos">数据</div>',
    $feedWidget,
    null
);
assertImageContains('<div>网格</div><div>数据</div>', $feedNearMatches, 'Feed 不把相似 class 或 data-class 当成照片集');

$renderedExcerpt = '<div class="photos large" data-void-photo-set data-void-photo-count="3" data-void-photo-layout="strip"><figure>图</figure></div><p>保留</p>';
assertImageSame('<p>保留</p>', Contents::excerptEx($renderedExcerpt, null, null), '摘要移除带 data 属性的已渲染 photos');
assertImageSame('保留', Contents::excerptEx('[PHOTOS mode="story"]保留[/PHOTOS]', null, null), '摘要移除带属性及大小写变化的 photos 标记');
assertImageSame(
    '<p>保留</p>',
    Contents::excerptEx('<div data-void-photo-set><figure><div>嵌套</div></figure></div><p>保留</p>', null, null),
    '摘要完整移除包含嵌套 div 的照片集'
);
assertImageSame(
    '<div class="photos-grid">网格</div><div data-class="photos">数据</div>',
    Contents::excerptEx('<div class="photos-grid">网格</div><div data-class="photos">数据</div>', null, null),
    '摘要保留相似 class 和 data-class 容器'
);
assertImageSame(
    '[photoshop]设计[/photoshop][photos-note]说明[/photos-note]',
    Contents::excerptEx('[photoshop]设计[/photoshop][photos-note]说明[/photos-note]', null, null),
    '摘要不误删名称相近的 shortcode'
);

$scriptFakePhotos = '<script>const s = \'<div class="photos"><p>fake</p>\';</script><div class="photos"><p>real</p></div><p>保留</p>';
assertImageSame(
    '<script>const s = \'<div class="photos"><p>fake</p>\';</script><p>保留</p>',
    Contents::excerptEx($scriptFakePhotos, null, null),
    '摘要解包跳过 script 内的伪 photos div，不截断后续内容'
);
assertImageSame(
    '<script>const s = \'<div class="photos"><p>fake</p>\';</script><p>real</p><p>保留</p>',
    Contents::contentEx($scriptFakePhotos, $feedWidget, null),
    'Feed 解包跳过 script 内的伪 photos div 并正常解包后续真实图集'
);

assertImageSame('', Contents::parseImages(''), '空图片内容保持不变');
assertImageSame(null, Contents::parseImages(null), '非字符串图片内容保持不变');

if ($failures > 0) {
    fwrite(STDERR, "{$failures} image contract test(s) failed.\n");
    exit(1);
}

echo "All Contents image contract tests passed.\n";
