<?php
/**
 * banner-source.php
 *
 * 封面文章主图来源说明
 *
 * @author      熊猫小A
 * @version     2026-03-20 0.1
 */
if (!defined('__TYPECHO_ROOT_DIR__')) exit;

if (!Contents::shouldShowBannerSource($this, 'cover')) {
    return;
}

$bannerSourceHtml = Contents::getBannerSourceHtml($this->fields->bannerSource);
if ($bannerSourceHtml === '') {
    return;
}
?>
<div class="banner-source banner-source--dark">
    <div class="banner-source__inner">
        <p class="banner-source__text"><?php echo $bannerSourceHtml; ?></p>
    </div>
</div>
