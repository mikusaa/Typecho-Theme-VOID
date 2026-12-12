<?php
/**
 * head.php
 * 
 * <head>
 * 
 * @author      熊猫小A
 * @version     2019-01-15 0.1
 */
if (!defined('__TYPECHO_ROOT_DIR__')) exit;
require_once __DIR__ . '/../libs/Settings/bootstrap.php';
$setting = $GLOBALS['VOIDSetting']; 

if (isset($_POST['void_action'])) {
    if ($_POST['void_action'] == 'getLoginAction') {
        if ($this->request->isPost()) {
            echo $this->options->loginAction;
        }
        exit;
    }
}
?>
<!DOCTYPE HTML>
<html>
    <head>
    <meta charset="<?php $this->options->charset(); ?>">
    <meta name="renderer" content="webkit">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <script>
    (function () {
        var mode = <?php echo intval($setting['colorScheme']); ?>;
        var override = document.cookie.match(/(?:^|; )void_theme_override=(light|dark)(?:;|$)/);
        var isDark = false;

        if (override) {
            isDark = override[1] === 'dark';
        } else if (mode === 2) {
            isDark = true;
        } else if (mode === 3) {
            isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        }

        document.documentElement.classList.toggle('theme-dark', isDark);
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    })();
    </script>
    <?php 
    $banner = '';
    $description = '';
    $isContentPage = $this->have() && ($this->is('post') || $this->is('page'));
    $pageUrl = $isContentPage
        ? Utils::decodeHtmlEntities(Utils::captureOutput($this, 'permalink'))
        : Utils::getRequestPageUrl($this->options->rootUrl, $this->request->getRequestUri());
    if($isContentPage){
        if($this->fields->banner != '')
            $banner=$this->fields->banner;
        if($this->fields->excerpt != '')
            $description = $this->fields->excerpt;
        if($description == '') {
            ob_start();
            $this->excerpt(50);
            $description = ob_get_clean();
        }
    }else{
        $description = Helper::options()->description;
    }
    $pageTitle = Contents::titleText($this);
    $siteTitle = Utils::decodeHtmlText(Utils::captureOutput($this->options, 'title'));
    $authorName = $isContentPage ? Utils::decodeHtmlText(Utils::captureOutput($this, 'author')) : '';
    $description = Utils::decodeHtmlText($description);

    ob_start();
    Utils::index('/search/');
    $searchBase = ob_get_clean();
    ob_start();
    Utils::index('/');
    $homeUrl = ob_get_clean();
    $buildTime = VOID_Settings_Resolver::normalizeBuildTime($setting['buildTime'] ?? '');
    if ($buildTime === '') {
        ob_start();
        Utils::getBuildTime('');
        $buildTime = ob_get_clean();
    }
    ob_start();
    Utils::indexTheme('/assets/libs/emotes/');
    $emotesBase = ob_get_clean();
    $mathJaxUrl = '';
    if ($setting['enableMath']) {
        ob_start();
        Utils::indexTheme('/assets/libs/mathjax/4.1.3/tex-svg.js');
        $mathJaxUrl = ob_get_clean();
    }
    ob_start();
    Utils::index('/action/void?');
    $votePath = ob_get_clean();
    ob_start();
    Utils::indexTheme('/assets/fonts/fontsource/open-sans/5.3.0-r1/wght.css');
    $openSansStylesheet = ob_get_clean();
    ob_start();
    Utils::indexTheme('/assets/fonts/fontsource/noto-serif-sc/5.3.0-r1/wght.css');
    $serifFontStylesheet = ob_get_clean();
    $firaCodeStylesheet = '';
    if ($setting['useFiraCodeFont']) {
        ob_start();
        Utils::indexTheme('/assets/fonts/fontsource/fira-code/5.3.0-r1/400.css');
        $firaCodeStylesheet = ob_get_clean();
    }
    ob_start();
    Utils::indexTheme('/assets/libs/prism/prism-202a09d274.js');
    $prismJsUrl = ob_get_clean();
    ob_start();
    Utils::indexTheme('/assets/libs/hyphen/hyphen-dc82233908.js');
    $hyphenJsUrl = ob_get_clean();
    ob_start();
    Utils::indexTheme('/assets/libs/photoswipe/photoswipe-bundle-c7008283af.js');
    $photoswipeJsUrl = ob_get_clean();
    ob_start();
    Utils::indexTheme('/assets/libs/photoswipe/photoswipe-8bdcbb6ace.css');
    $photoswipeCssUrl = ob_get_clean();
    ob_start();
    Utils::indexTheme('/assets/libs/emotes/emote-picker-8bb0eaeec2.js');
    $emotePickerJsUrl = ob_get_clean();
    ob_start();
    Utils::indexTheme('/assets/libs/emotes/emote-picker-537ad650eb.css');
    $emotePickerCssUrl = ob_get_clean();

    $voidConfig = VOID_Settings_FrontendConfig::build($setting, array(
        'searchBase' => $searchBase,
        'home' => $homeUrl,
        'buildTime' => $buildTime,
        'mathJaxUrl' => $mathJaxUrl,
        'emotesBase' => $emotesBase,
        'votePath' => $votePath,
        'fontStylesheets' => array(
            'serif' => $serifFontStylesheet
        ),
        'lazyAssets' => array(
            'prismJs' => $prismJsUrl,
            'hyphenJs' => $hyphenJsUrl,
            'photoswipeJs' => $photoswipeJsUrl,
            'photoswipeCss' => $photoswipeCssUrl,
            'emotePickerJs' => $emotePickerJsUrl,
            'emotePickerCss' => $emotePickerCssUrl
        ),
        'version' => (string) $GLOBALS['VOIDVersion']
    ));
    ?>
    <title><?php echo Utils::escapeHtml($pageTitle); ?></title>
    <?php if($isContentPage): ?>
    <meta name="author" content="<?php echo Utils::escapeHtml($authorName); ?>" />
    <?php endif; ?>
    <meta name="description" content="<?php echo Utils::escapeHtml($description); ?>" />
    <meta property="og:title" content="<?php echo Utils::escapeHtml($pageTitle); ?>" />
    <meta property="og:description" content="<?php echo Utils::escapeHtml($description); ?>" />
    <meta property="og:site_name" content="<?php echo Utils::escapeHtml($siteTitle); ?>" />
    <meta property="og:type" content="<?php echo $isContentPage ? 'article' : 'website'; ?>" />
    <meta property="og:url" content="<?php echo Utils::escapeHtml($pageUrl); ?>" />
    <?php if((string) $banner !== ''): ?>
    <meta property="og:image" content="<?php echo Utils::escapeHtml($banner); ?>" />
    <?php endif; ?>
    <?php if($isContentPage): ?>
    <meta property="article:published_time" content="<?php echo date('c', $this->created); ?>" />
    <meta property="article:modified_time" content="<?php echo date('c', $this->modified); ?>" />
    <?php endif; ?>
    <meta name="twitter:title" content="<?php echo Utils::escapeHtml($pageTitle); ?>" />
    <meta name="twitter:description" content="<?php echo Utils::escapeHtml($description); ?>" />
    <meta name="twitter:card" content="summary" />
    <?php if(trim((string) $setting['twitterId']) !== ''): ?>
    <meta name="twitter:site" content="<?php echo Utils::escapeHtml('@' . $setting['twitterId']); ?>" />
    <meta name="twitter:creator" content="<?php echo Utils::escapeHtml('@' . $setting['twitterId']); ?>" />
    <?php endif; ?>
    <?php if((string) $banner !== ''): ?>
    <meta name="twitter:image" content="<?php echo Utils::escapeHtml($banner); ?>" />
    <?php endif; ?>
    <?php $this->header('commentReply=&description=&social=0'); ?>

    <!--CSS-->
    <link rel="preload" href="<?php Utils::indexTheme('/assets/fonts/fontsource/open-sans/5.3.0-r1/files/open-sans-latin-wght-normal.woff2'); ?>" as="font" type="font/woff2" crossorigin="anonymous">
    <link rel="preload" href="<?php Utils::indexTheme('/assets/fonts/void-icon.woff2'); ?>" as="font" type="font/woff2" crossorigin="anonymous">
    <link rel="stylesheet" href="<?php Utils::indexTheme('/assets/bundle-3b97cdf947.css');?>">
    <link rel="stylesheet" href="<?php Utils::indexTheme('/assets/VOID-b44c764274.css');?>">
    <link rel="stylesheet" href="<?php echo Utils::escapeHtml($openSansStylesheet); ?>" media="print" onload="this.media='all'">
    <noscript><link rel="stylesheet" href="<?php echo Utils::escapeHtml($openSansStylesheet); ?>"></noscript>
    <?php if(Utils::isSerif($setting)): ?>
        <link id="stylesheet_noto" rel="stylesheet" href="<?php echo Utils::escapeHtml($serifFontStylesheet); ?>" media="print" onload="this.media='all'">
        <noscript><link rel="stylesheet" href="<?php echo Utils::escapeHtml($serifFontStylesheet); ?>"></noscript>
    <?php endif; ?>
    <?php if($setting['useFiraCodeFont']): ?>
        <link rel="stylesheet" href="<?php echo Utils::escapeHtml($firaCodeStylesheet); ?>" media="print" onload="this.media='all'">
        <noscript><link rel="stylesheet" href="<?php echo Utils::escapeHtml($firaCodeStylesheet); ?>"></noscript>
    <?php endif; ?>

    <!--JS-->
    <script>
    window.VOIDConfig = <?php echo Utils::encodeJsonForHtml($voidConfig, '{}'); ?>;
    </script>
    <script src="<?php Utils::indexTheme('/assets/header-b4fe762e9e.js'); ?>"></script>
    
    <?php echo $setting['head']; ?>
    <style>
        <?php if($setting['desktopBannerHeight'] !== ''): ?>
        @media screen and (min-width: 768px){
            main>.lazy-wrap{min-height: <?php echo $setting['desktopBannerHeight']; ?>vh;}
        }
        <?php endif; ?>

        <?php if($setting['mobileBannerHeight'] !== ''): ?>
        @media screen and (max-width: 767px){
            main>.lazy-wrap{min-height: <?php echo $setting['mobileBannerHeight']; ?>vh;}
        }
        <?php endif; ?>
    </style>

    <?php if (array_key_exists('src', $setting['brandFont']) && !empty($setting['brandFont']['src'])): ?>
    <style>
    @font-face {
        font-family: "BrandFont";
        src: url("<?php echo $setting['brandFont']['src']; ?>");
        font-display: swap;
    }
    .brand {
        font-family: BrandFont, sans-serif;
        font-style: <?php echo $setting['brandFont']['style']; ?>!important;
        font-weight: <?php echo $setting['brandFont']['weight']; ?>!important;
    }
    </style>
    <?php endif; ?>

    <?php if($setting['useFiraCodeFont']): ?>
        <style>.yue code, .yue tt {font-family: "Fira Code", Menlo, Monaco, Consolas, "Courier New", monospace}</style>
    <?php endif; ?>

    </head>
