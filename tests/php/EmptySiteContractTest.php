<?php

if (!defined('__TYPECHO_ROOT_DIR__')) {
    define('__TYPECHO_ROOT_DIR__', dirname(__DIR__, 2));
}

class EmptySiteQuery
{
    public $table = null;
    public $wheres = array();
    public $orders = array();
    public $limit = null;

    public function from($table)
    {
        $this->table = $table;
        return $this;
    }

    public function where($condition, $value = null)
    {
        $this->wheres[] = func_num_args() > 1 ? array($condition, $value) : array($condition);
        return $this;
    }

    public function order($field, $direction)
    {
        $this->orders[] = array($field, $direction);
        return $this;
    }

    public function limit($limit)
    {
        $this->limit = $limit;
        return $this;
    }
}

class Typecho_Db
{
    const SORT_ASC = 'ASC';

    public static $row = null;
    public static $lastSelectFields = array();
    public static $lastQuery = null;
    public static $fetchRowCalls = 0;
    private static $instance;

    public static function get()
    {
        if (!self::$instance) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    public function select()
    {
        self::$lastSelectFields = func_get_args();
        return new EmptySiteQuery();
    }

    public function fetchRow($query)
    {
        self::$fetchRowCalls += 1;
        self::$lastQuery = $query;
        return self::$row;
    }
}

class EmptySiteOptions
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

    public function charset()
    {
        echo 'UTF-8';
    }

    public function index($path)
    {
        echo 'https://example.test' . $path;
    }

    public function themeUrl($path)
    {
        echo 'https://example.test/usr/themes/VOID' . $path;
    }

    public function title()
    {
        echo $this->values['title'];
    }
}

class Helper
{
    public static $options;

    public static function options()
    {
        return self::$options;
    }
}

class Contents
{
    public static function titleText($archive)
    {
        return 'Empty site contract';
    }

    public static function title($archive)
    {
        echo 'Empty site contract';
    }
}

class EmptySiteRequest
{
    private $uri;

    public function __construct($uri)
    {
        $this->uri = $uri;
    }

    public function getRequestUri()
    {
        return $this->uri;
    }

    public function isPost()
    {
        return false;
    }
}

class EmptySiteHeadWidget
{
    public $created = 1609459200;
    public $excerptCalls = 0;
    public $fields;
    public $author;
    public $modified = 1609459200;
    public $options;
    public $permalink = 'https://example.test/post.html';
    public $request;
    private $archiveType;
    private $hasContent;
    private $throwOnExcerpt;

    public function __construct($archiveType, $hasContent, $throwOnExcerpt)
    {
        $this->archiveType = $archiveType;
        $this->hasContent = $hasContent;
        $this->throwOnExcerpt = $throwOnExcerpt;
        $this->author = (object) array('screenName' => 'author');
        $this->fields = (object) array('banner' => '', 'excerpt' => '');
        $this->options = Helper::options();
        $this->request = new EmptySiteRequest('/' . $archiveType . '/');
    }

    public function author()
    {
        echo 'author';
    }

    public function excerpt($length)
    {
        ++$this->excerptCalls;
        if ($this->throwOnExcerpt) {
            throw new RuntimeException('Non-content archive called excerpt()');
        }
        echo 'post excerpt';
    }

    public function have()
    {
        return $this->hasContent;
    }

    public function header($rules)
    {
    }

    public function is($type)
    {
        return $type === $this->archiveType;
    }

    public function permalink()
    {
        echo $this->permalink;
    }

    public function render($path)
    {
        ob_start();
        try {
            include $path;
            return ob_get_clean();
        } catch (Exception $exception) {
            ob_end_clean();
            throw $exception;
        }
    }
}

// 主题源码使用 Typecho 1.3 命名空间类名；替身按下划线名声明，再像核心一样建立别名。
class_alias('Typecho_Db', 'Typecho\Db');

require_once dirname(__DIR__, 2) . '/libs/Utils.php';

$failures = 0;

function emptySiteAssertSame($expected, $actual, $message)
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

function emptySiteAssertContains($needle, $haystack, $message)
{
    emptySiteAssertSame(true, strpos($haystack, $needle) !== false, $message);
}

function emptySiteCaptureBuildTime()
{
    ob_start();
    Utils::getBuildTime();
    return ob_get_clean();
}

foreach (array(
    null,
    false,
    array(),
    array('created' => 0),
    array('created' => '0'),
    array('created' => ''),
    array('created' => -1)
) as $emptyRow) {
    Typecho_Db::$row = $emptyRow;
    $before = date('Y-m-d\TH:i');
    $actual = emptySiteCaptureBuildTime();
    $after = date('Y-m-d\TH:i');
    emptySiteAssertSame(
        true,
        $actual === $before || $actual === $after,
        '空内容或无效时间戳查询 ' . var_export($emptyRow, true) . ' 回退当前时间而非 Unix 纪元'
    );
}

Typecho_Db::$row = array('created' => '1609459200');
emptySiteAssertSame(
    date('Y-m-d\TH:i', 1609459200),
    emptySiteCaptureBuildTime(),
    '有已发布文章时输出最早公开文章时间'
);
emptySiteAssertSame(
    array('table.contents.created'),
    Typecho_Db::$lastSelectFields,
    'getBuildTime 只查询 created 列'
);
emptySiteAssertSame(
    array(
        array('table.contents.type IN ?', array('post', 'page')),
        array('table.contents.status = ?', 'publish'),
        array('table.contents.password IS NULL'),
        array('table.contents.created > ?', 0)
    ),
    Typecho_Db::$lastQuery->wheres,
    'getBuildTime 仅查询非草稿的公开文章与独立页面且排除 created <= 0'
);
emptySiteAssertSame(
    array(array('table.contents.created', Typecho_Db::SORT_ASC)),
    Typecho_Db::$lastQuery->orders,
    'getBuildTime 按 created 升序取最早文章'
);
emptySiteAssertSame(
    1,
    Typecho_Db::$lastQuery->limit,
    'getBuildTime 只取 1 条记录'
);

$beforeOverrideQueries = Typecho_Db::$fetchRowCalls;
$GLOBALS['VOIDSetting'] = array('buildTime' => '2017-12-28');
emptySiteAssertSame(
    '2017-12-28T00:00',
    emptySiteCaptureBuildTime(),
    '超高级设置配置有效 buildTime 时直接输出覆盖值'
);
emptySiteAssertSame(
    $beforeOverrideQueries,
    Typecho_Db::$fetchRowCalls,
    '命中 buildTime 覆盖时不额外查询数据库'
);

$GLOBALS['VOIDSetting'] = array('buildTime' => 'invalid-date');
emptySiteAssertSame(
    date('Y-m-d\TH:i', 1609459200),
    emptySiteCaptureBuildTime(),
    '超高级设置 buildTime 无效时回退数据库查询'
);
emptySiteAssertSame(
    $beforeOverrideQueries + 1,
    Typecho_Db::$fetchRowCalls,
    'buildTime 无效时重新执行数据库查询'
);

$_POST = array();
$_COOKIE = array();
$GLOBALS['VOIDVersion'] = 'test';
$GLOBALS['VOIDSetting'] = array(
    'brandFont' => array(),
    'buildTime' => '',
    'colorScheme' => 3,
    'desktopBannerHeight' => '',
    'enableMath' => false,
    'head' => '',
    'headerMode' => 0,
    'indexStyle' => 0,
    'lazyload' => false,
    'lineNumbers' => false,
    'mobileBannerHeight' => '',
    'pjax' => false,
    'serifincontent' => false,
    'siteBg' => '',
    'siteBgVertical' => '',
    'twitterId' => '',
    'useFiraCodeFont' => false,
    'VOIDPlugin' => false
);

$headTemplate = dirname(__DIR__, 2) . '/includes/head.php';
Helper::$options = new EmptySiteOptions(array(
    'description' => '',
    'loginAction' => 'https://example.test/action/login',
    'rootUrl' => 'https://example.test',
    'title' => 'Empty site'
));
Typecho_Db::$row = null;

foreach (array('index', 'search', 'category', 'archive', '404') as $archiveType) {
    $widget = new EmptySiteHeadWidget($archiveType, false, true);
    $rendered = $widget->render($headTemplate);

    emptySiteAssertSame(0, $widget->excerptCalls, $archiveType . ' 空上下文不调用文章摘要 API');
    emptySiteAssertContains('<meta name="description" content="" />', $rendered, $archiveType . ' 保留空站点描述');
    emptySiteAssertContains('<meta property="og:description" content="" />', $rendered, $archiveType . ' 保留空 OG 描述');
    emptySiteAssertContains('<meta name="twitter:description" content="" />', $rendered, $archiveType . ' 保留空 Twitter 描述');
    emptySiteAssertContains('"buildTime":"', $rendered, $archiveType . ' 仍能生成完整前端配置');
}

Helper::$options = new EmptySiteOptions(array(
    'description' => 'site description',
    'loginAction' => 'https://example.test/action/login',
    'rootUrl' => 'https://example.test',
    'title' => 'Empty site'
));
$archiveWithDescription = new EmptySiteHeadWidget('search', false, true);
$descriptionHead = $archiveWithDescription->render($headTemplate);
emptySiteAssertSame(0, $archiveWithDescription->excerptCalls, '非内容页有站点描述时也不调用文章摘要 API');
emptySiteAssertSame(3, substr_count($descriptionHead, 'content="site description"'), '站点描述复用于三处描述元数据');

$post = new EmptySiteHeadWidget('post', true, false);
$postHead = $post->render($headTemplate);
emptySiteAssertSame(1, $post->excerptCalls, '真实文章缺少自定义摘要时只调用一次文章摘要 API');
emptySiteAssertSame(3, substr_count($postHead, 'content="post excerpt"'), '文章摘要复用于三处描述元数据');

if ($failures > 0) {
    fwrite(STDERR, "{$failures} empty-site contract test(s) failed.\n");
    exit(1);
}

echo "All empty-site contract tests passed.\n";
