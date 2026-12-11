<?php
/**
 * footer.php
 *
 * 底栏
 *
 * @author      熊猫小A
 * @version     2019-01-15 0.1
 */
if (!defined('__TYPECHO_ROOT_DIR__')) exit;
$setting = $GLOBALS['VOIDSetting'];
?>
        <footer>
            <div class="container wide">
                <section>
                    <p>© <?php echo date('Y '); ?> <span class="brand"><?php echo Utils::escapeHtml(Utils::decodeHtmlText($this->options->title)); ?></span></p>
                    <p>感谢陪伴：<button type="button" id="uptime" class="uptime-toggle" title="点击切换时间视角"></button></p>
                </section>
                <section>
                    <p>Powered by <a href="http://typecho.org/">Typecho</a> • <a href="https://blog.imalan.cn/archives/247/">Theme VOID</a></p>
                    <p><?php echo $setting['footer']; ?></p>
                </section>
            </div>
        </footer>

        <!--侧边控制按钮-->
        <aside id="ctrler-panel">
            <div class="ctrler-item" id="go-top">
                <a target="_self" aria-label="返回顶部" href="javascript:void(0);" style="transform: translateX(-2px);" onclick="VOID_SmoothScroller.scrollTo(0);"><i class="voidicon-up"></i></a>
            </div>

            <?php if($this->user->hasLogin()): ?>
                <div class="ctrler-item hidden-xs">
                    <a target="_blank" aria-label="进入后台" href="<?php $this->options->adminUrl(); ?>" style="transform: translateX(-2px);"><i class="voidicon-login"></i></a>
                </div>
                <div class="ctrler-item hidden-xs">
                    <a target="_blank" aria-label="管理评论" href="<?php $this->options->adminUrl('manage-comments.php'); ?>" style="transform: translateX(-2px);"><i class="voidicon-comment"></i></a>
                </div>
            <?php endif; ?>

            <div aria-label="展开或关闭设置面板" id="toggle-setting-pc" class="ctrler-item hidden-xs">
                <a target="_self" href="javascript:void(0);" style="transform: translateX(-2px);" onclick="VOID_Ui.toggleSettingPanel();"><i class="voidicon-cog"></i></a>
            </div>
            <div aria-label="展开或关闭文章目录" class="ctrler-item" id="toggle-toc">
                <a target="_self" href="javascript:void(0);" style="margin-left: -2px" onclick="TOC.toggle()"><i class="voidicon-left"></i></a>
            </div>
        </aside>

        <!--站点设置面板-->
        <aside hidden id="setting-panel">
            <section>
                <div id="toggle-night">
                    <button type="button" data-theme-state="auto" aria-label="跟随主题设置；切换至日间模式" title="跟随主题设置；切换至日间模式" onclick="VOID_Ui.DarkModeSwitcher.toggleByHand();"><i aria-hidden="true"></i></button>
                </div>
                <div id="adjust-text-container">
                    <div class="adjust-text-item">
                        <a target="_self" href="javascript:void(0)" onclick="VOID_Ui.adjustTextsize(false);"><i class="voidicon-font"></i>-</a>
                        <span id="current_textsize"></span>
                        <a target="_self" href="javascript:void(0)" onclick="VOID_Ui.adjustTextsize(true);"><i class="voidicon-font"></i>+</a>
                    </div>
                    <div class="adjust-text-item">
                        <a target="_self" class="font-indicator <?php if(!Utils::isSerif($setting)) echo ' checked'; ?>" href="javascript:void(0)" onclick="VOID_Ui.toggleSerif(this, false);">Sans</a>
                        <a target="_self" class="font-indicator <?php if(Utils::isSerif($setting)) echo ' checked'; ?>" href="javascript:void(0)" onclick="VOID_Ui.toggleSerif(this, true);">Serif</a>
                    </div>
                </div>
            </section>
            <section id="links">
                <?php if(!$this->user->hasLogin()): ?>
                    <a target="_self" class="link" href="javascript:void(0)" onclick="VOID_Ui.toggleLoginForm()"><i class="voidicon-user"></i></a>       
                <?php endif; ?>
                <a class="link" title="RSS" target="_blank" href="<?php $this->options->feedUrl(); ?>"><i class="voidicon-rss"></i></a>
                <?php
                    foreach ($setting['link'] as $link) {
                        $safeHref = Utils::getSafeLinkUrl(isset($link['href']) ? $link['href'] : null);
                        if (null === $safeHref) continue;
                        $name = Utils::escapeHtml($link['name']);
                        $target = Utils::escapeHtml($link['target']);
                        $href = Utils::escapeHtml($safeHref);
                        $icon = Utils::escapeHtml($link['icon']);
                        echo "<a class=\"link\" title=\"{$name}\" target=\"{$target}\" href=\"{$href}\"><i class=\"voidicon-{$icon}\"></i></a>";
                    }
                ?>
            </section>
            <section id="login-panel" <?php if($this->user->hasLogin()) echo 'class="force-show"'; ?>>
                <?php if(!$this->user->hasLogin()): ?>
                    <?php $loginAction = Utils::decodeHtmlEntities(Utils::captureOutput($this->options, 'loginAction')); ?>
                    <form action="<?php echo Utils::escapeHtml($loginAction); ?>" id="loggin-form" method="post" name="login" role="form">
                        <div id="loggin-inputs">
                            <input type="text" name="name" autocomplete="username" placeholder="请输入用户名" required/>
                            <input type="password" name="password" autocomplete="current-password" placeholder="请输入密码" required/>
                            <input type="hidden" name="referer" value="<?php 
                                if($this->have() && ($this->is('post') || $this->is('page'))) {
                                    $referer = Utils::decodeHtmlEntities(Utils::captureOutput($this, 'permalink'));
                                    echo Utils::escapeHtml($referer);
                                } else {
                                    $referer = Utils::getRequestPageUrl($this->options->rootUrl, $this->request->getRequestUri());
                                    echo htmlspecialchars($referer, ENT_QUOTES, 'UTF-8');
                                }
                            ?>">
                        </div>
                        <div class="buttons" id="loggin-buttons">
                            <button class="btn btn-normal" type="button" onclick="document.getElementById('login-panel').classList.remove('show');document.getElementById('setting-panel').classList.remove('show')">关闭</button>
                            <button class="btn btn-normal" type="submit" onclick="VOID_Ui.rememberPos()">登录</button>
                            <span hidden id="wait" class="btn btn-normal">请稍等……</span>
                        </div>
                    </form>
                <?php else: ?>
                    <div class="buttons" id="manage-buttons">
                        <a class="btn btn-normal" no-pjax target="_blank" href="<?php $this->options->adminUrl(); ?>">后台</a>
                        <a class="btn btn-normal" no-pjax title="登出" onclick="VOID_Ui.rememberPos()" href="<?php $this->options->logoutUrl(); ?>">登出</a>
                    </div>
                <?php endif; ?> 
            </section> 
        </aside>

        <?php
            $serviceWorkerSetting = isset($setting['serviceworker']) && is_string($setting['serviceworker'])
                ? $setting['serviceworker']
                : '';
            $serviceWorkerUri = empty($serviceWorkerSetting)
                ? null
                : '/' . ltrim($serviceWorkerSetting, '/');
        ?>
        <script id="void-service-worker-config" type="application/json"><?php echo Utils::encodeJsonForHtml($serviceWorkerUri); ?></script>
        <script defer src="<?php Utils::indexTheme('/assets/service-worker-registration-2a91592b93.js'); ?>"></script>
        <script src="<?php Utils::indexTheme('/assets/bundle-header-054bac83fe.js'); ?>"></script>
        <script src="<?php Utils::indexTheme('/assets/bundle-4590e7a4b4.js'); ?>"></script>
        <script src="<?php Utils::indexTheme('/assets/VOID-e826f642b8.js'); ?>"></script>
        <?php if($setting['pjax']): ?>
        <script>
            if (VOID.pjaxReloadHandler) {
                document.removeEventListener('pjax:complete', VOID.pjaxReloadHandler);
            }
            VOID.pjaxReloadHandler = function(event){
                var options = VOID.resolvePjaxOptions(arguments);
                if (!VOID.isMainPjaxRequest(options)) {
                    return;
                }
                <?php echo $setting['pjaxreload']; ?>
            };
            document.addEventListener('pjax:complete', VOID.pjaxReloadHandler);
            <?php if(Utils::isPluginAvailable('ExSearch')): ?>
            function ExSearchCall(item, context){
                var element = item && item.nodeType === 1 ? item : null;
                if (!element && context && context.element && context.element.nodeType === 1) {
                    element = context.element;
                }
                if (!element && item && item[0] && item[0].nodeType === 1) {
                    element = item[0];
                }
                if (!element && item && item.el && item.el.nodeType === 1) {
                    element = item.el;
                }
                if (!element) {
                    return;
                }

                var closeButton = document.querySelector('.ins-close');
                if (closeButton) {
                    closeButton.click();
                }

                var url = element.getAttribute('data-url') || (context && context.url) || '';
                if (!url) {
                    return;
                }

                if (window.VoidPjax && typeof window.VoidPjax.visit === 'function') {
                    window.VoidPjax.visit({
                        url: url,
                        container: '#pjax-container',
                        fragment: '#pjax-container',
                        timeout: 8000
                    });
                } else {
                    window.open(url, '_self');
                }
            }
            <?php endif; ?>
        </script>
        <?php endif; ?>
        <?php $this->footer(); ?>
    </body>
</html>
