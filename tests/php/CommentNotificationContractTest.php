<?php

if (!defined('__TYPECHO_ROOT_DIR__')) {
    define('__TYPECHO_ROOT_DIR__', dirname(__DIR__, 2));
}

require_once dirname(__DIR__, 2) . '/libs/Utils.php';

$failures = 0;

function commentNotificationAssertSame($expected, $actual, $message)
{
    global $failures;

    if ($expected === $actual) {
        return;
    }

    ++$failures;
    fwrite(
        STDERR,
        "FAIL: {$message}\nExpected: " . var_export($expected, true)
        . "\nActual:   " . var_export($actual, true) . "\n"
    );
}

commentNotificationAssertSame(
    "第一行<br>第二行<br>第三行<br>第四行<br>\n第五行",
    Utils::formatCommentNotification("第一行<br>第二行<br/>第三行<br />第四行\n第五行"),
    '兼容 HTML 换行标签并支持纯文本换行'
);

commentNotificationAssertSame(
    "第一行<br>\n第二行<br>\n第三行",
    Utils::formatCommentNotification("第一行\r\n第二行\r第三行"),
    '统一规范 CRLF 与 CR 换行为 <br> 换行'
);

commentNotificationAssertSame(
    '<strong>重要 &amp;</strong>，<strong>请先阅读</strong>',
    Utils::formatCommentNotification(
        '<strong class="ignored" onclick="alert(1)">重要 &amp;</strong>，<b>请先阅读</b>'
    ),
    '加粗标签统一为无属性的 strong'
);

commentNotificationAssertSame(
    '<em>斜体</em>、<em>强调</em>、<code>code</code>、<del>删除</del>、<del>旧规</del>',
    Utils::formatCommentNotification(
        '<em class="x">斜体</em>、<i onclick="alert(1)">强调</i>、<code data-x="1">code</code>、<del>删除</del>、<s style="color:red">旧规</s>'
    ),
    '支持安全行内 HTML 标签并剥离属性'
);

commentNotificationAssertSame(
    '<a href="https://example.com/rules?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">评论规则 &amp;</a>',
    Utils::formatCommentNotification(
        '<a href="https://example.com/rules?a=1&amp;b=2" target="_blank" onclick="alert(1)">评论规则 &amp;</a>'
    ),
    'HTTP 链接仅保留安全属性并保护新窗口上下文'
);

commentNotificationAssertSame(
    '<a href="/rules?q=1&amp;x=2" target="_self">站内规则</a>',
    Utils::formatCommentNotification(
        '<a href="/rules?q=1&amp;x=2" target="_self" rel="opener">站内规则</a>'
    ),
    '站内相对链接保留语义并丢弃未知属性'
);

commentNotificationAssertSame(
    '脚本链接 数据链接 邮件链接 无主机链接 畸形相对链接',
    Utils::formatCommentNotification(
        '<a href="javascript&colon;alert(1)">脚本链接</a> '
        . '<a href="data:text/html,test">数据链接</a> '
        . '<a href="mailto:test@example.com">邮件链接</a> '
        . '<a href="https:///missing-host">无主机链接</a> '
        . '<a href="rules%ZZ">畸形相对链接</a>'
    ),
    '拒绝 HTTP(S) 与相对地址之外的 HTML 链接协议'
);

commentNotificationAssertSame(
    'alert(1)图片片段<br><strong>安全</strong>',
    Utils::formatCommentNotification(
        '<script>alert(1)</script><img src=x onerror=alert(1)>图片<span class="x">片段</span>'
        . '<!-- 隐藏注释 --><br onclick="alert(1)"><strong onclick="alert(1)">安全</strong>'
    ),
    '不支持的标签与注释被移除且允许标签的属性不会进入输出'
);

commentNotificationAssertSame(
    '&lt;strong&gt;保持文字&lt;/strong&gt; &amp;',
    Utils::formatCommentNotification('&lt;strong&gt;保持文字&lt;/strong&gt; &amp;'),
    '已编码标签保持文字语义且实体不被重复编码'
);

commentNotificationAssertSame(
    '<strong><a href="https://example.com/">自动闭合</a></strong>',
    Utils::formatCommentNotification('<strong><a href="https://example.com/">自动闭合</strong>'),
    '不完整的允许标签不会越过评论提示容器'
);

commentNotificationAssertSame(
    '请先阅读 <a href="/about">评论规则</a> 与 <a href="https://example.com/wiki/Markdown_(syntax)?a=1&amp;b=2">Markdown 说明</a>',
    Utils::formatCommentNotification(
        '请先阅读 [评论规则](/about "查看规则") 与 [Markdown 说明](https://example.com/wiki/Markdown_(syntax)?a=1&b=2)'
    ),
    '支持 Markdown 站内相对链接、可选 title 与含括号的外链'
);

commentNotificationAssertSame(
    '<a href="https://example.com/a(b)">尖括号链接</a> 与 <a href="https://example.com/rules">https://example.com/rules</a>',
    Utils::formatCommentNotification(
        '[尖括号链接](<https://example.com/a(b)>) 与 <https://example.com/rules>'
    ),
    '支持 Markdown 尖括号链接与自动链接'
);

commentNotificationAssertSame(
    '<a href="/rules"><strong>重要</strong> <code>Markdown</code> 规则</a>',
    Utils::formatCommentNotification('[**重要** `Markdown` 规则](/rules)'),
    'Markdown 链接文字支持嵌套行内格式'
);

commentNotificationAssertSame(
    '脚本链接 数据链接 邮件链接 无主机链接 ',
    Utils::formatCommentNotification(
        '[脚本链接](javascript:alert(1)) '
        . '[数据链接](data:text/html,test) '
        . '[邮件链接](mailto:test@example.com) '
        . '[无主机链接](https:///missing-host) '
        . '[](https://example.com/empty-label)'
    ),
    'Markdown 链接同样拒绝不安全协议且不输出空标签链接'
);

commentNotificationAssertSame(
    '<strong>友善交流</strong>、<strong>务必阅读</strong>、<em>斜体</em>、<em>强调</em>、<strong><em>斜体加粗</em></strong>、<del>旧规则</del>',
    Utils::formatCommentNotification(
        '**友善交流**、__务必阅读__、*斜体*、_强调_、***斜体加粗***、~~旧规则~~'
    ),
    '支持 Markdown 加粗、斜体、斜体加粗与删除线'
);

commentNotificationAssertSame(
    '请<strong>友善交流</strong>，查看<em>说明</em>；保留 foo_bar_baz、2 * 3 * 4、**** 与 *转义* [原文](url)',
    Utils::formatCommentNotification(
        '请__友善交流__，查看_说明_；保留 foo_bar_baz、2 * 3 * 4、**** 与 \*转义\* \[原文\](url)'
    ),
    '中文无空格下划线可解析，同时保护英文标识符、乘号与反斜杠转义'
);

commentNotificationAssertSame(
    '使用 <code>&lt;script&gt;**不解析**&lt;/script&gt;</code>、<code>a ` b</code>、<code>&lt;code&gt;**原样**</code>',
    Utils::formatCommentNotification(
        '使用 `<script>**不解析**</script>`、``a ` b``、<code>&lt;code&gt;**原样**</code>'
    ),
    'Markdown 与 HTML 行内代码内部均不做二次解析'
);

commentNotificationAssertSame(
    '<strong><a href="https://example.com/a_b_c" target="_blank" rel="noopener noreferrer">外链_说明</a></strong> 与 <strong><a href="/about">站内规则</a></strong>',
    Utils::formatCommentNotification(
        '**<a href="https://example.com/a_b_c" target="_blank">外链_说明</a>** 与 <strong>[站内规则](/about)</strong>'
    ),
    '支持 Markdown 与 HTML 混写且不误伤 HTML 属性与链接中的下划线'
);

commentNotificationAssertSame(
    '<a href="/outer">外层 内层</a> 与 <strong><a href="/cross">交叉</a></strong> 与 1 &lt; 2',
    Utils::formatCommentNotification(
        '<a href="/outer">外层 [内层](/inner)</a> 与 **<a href="/cross">交叉**</a> 与 1 < 2'
    ),
    '禁止嵌套链接、安全收敛交叉标签并转义孤立尖括号'
);

commentNotificationAssertSame(
    '',
    Utils::formatCommentNotification("   \r\n\t  "),
    '纯空白输入返回空字符串'
);

commentNotificationAssertSame(
    '',
    Utils::formatCommentNotification(array('not', 'a', 'string')),
    '非法设置类型安全回退为空字符串'
);

$commentsTemplate = file_get_contents(dirname(__DIR__, 2) . '/includes/comments.php');
commentNotificationAssertSame(
    true,
    strpos($commentsTemplate, 'Utils::formatCommentNotification($setting[\'commentNotification\'])') !== false,
    '评论模板使用受限格式化器输出提示语'
);

if ($failures > 0) {
    fwrite(STDERR, "{$failures} comment notification contract test(s) failed.\n");
    exit(1);
}

echo "All comment notification contract tests passed.\n";
