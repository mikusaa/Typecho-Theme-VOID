<?php

if (!defined('__TYPECHO_ROOT_DIR__')) {
    define('__TYPECHO_ROOT_DIR__', dirname(__DIR__, 2));
}

class RepositoryQuery
{
    public $owner;
    public $table;
    public $where = array();
    public $orders = array();
    public $limitValue;

    public function __construct($owner = null)
    {
        $this->owner = $owner;
    }

    public function select()
    {
        return $this;
    }

    public function from($table)
    {
        $this->table = $table;
        return $this;
    }

    public function where($expression)
    {
        $arguments = func_get_args();
        array_shift($arguments);
        $this->where[] = array($expression, $arguments);
        return $this;
    }

    public function order($field, $direction)
    {
        $this->orders[] = array($field, $direction);
        return $this;
    }

    public function limit($limit)
    {
        $this->limitValue = $limit;
        return $this;
    }

    public function firstWhereValue()
    {
        return isset($this->where[0][1][0]) ? $this->where[0][1][0] : null;
    }
}

class Typecho_Db
{
    const SORT_DESC = 'DESC';
    const SORT_ASC = 'ASC';

    public static $instance;
    public static $componentRows = array();
    public static $commentRows = array();
    public static $relationshipRows = array();
    public static $contentLookupRows = array();
    public static $queries = array();

    public static function get()
    {
        if (!self::$instance) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    public function select()
    {
        return new RepositoryQuery();
    }

    public function fetchRow($query, $callback = null)
    {
        self::$queries[] = $query;
        if ($query->owner) {
            if (isset($query->where[0][0])
                && in_array($query->where[0][0], array('cid = ?', 'coid = ?', 'mid = ?'), true)) {
                $id = $query->firstWhereValue();
                $row = isset(self::$componentRows[$query->owner][$id])
                    ? self::$componentRows[$query->owner][$id] : array();
            } else {
                $row = empty(self::$contentLookupRows)
                    ? false : array_shift(self::$contentLookupRows);
            }
            if ($callback && $row) {
                call_user_func($callback, $row);
            }
            return $row;
        }

        return empty(self::$contentLookupRows)
            ? false : array_shift(self::$contentLookupRows);
    }

    public function fetchAll($query)
    {
        self::$queries[] = $query;
        if ($query->table === 'table.comments') {
            return self::$commentRows;
        }
        if ($query->table === 'table.relationships') {
            return self::$relationshipRows;
        }
        return array();
    }
}

class RepositoryComponent
{
    public static $pool = array();
    public static $allocCalls = array();
    public static $allocWithAliasCalls = array();
    public static $destroyCalls = array();

    public $cid;
    public $coid;
    public $mid;
    public $name;
    public $permalink;
    public $title;
    public $type;
    public $stack = array();

    private $owner;

    public function __construct($owner)
    {
        $this->owner = $owner;
    }

    public static function alloc()
    {
        $class = static::class;
        self::$allocCalls[$class] = (self::$allocCalls[$class] ?? 0) + 1;
        if (!isset(self::$pool[$class])) {
            self::$pool[$class] = new static($class);
        }
        return self::$pool[$class];
    }

    public static function allocWithAlias($alias = null)
    {
        $class = static::class;
        self::$allocWithAliasCalls[$class] = (self::$allocWithAliasCalls[$class] ?? 0) + 1;
        $key = $class . (isset($alias) ? '@' . $alias : '');
        if (!isset(self::$pool[$key])) {
            self::$pool[$key] = new static($class);
        }
        return self::$pool[$key];
    }

    public static function destroy($alias = null)
    {
        $class = static::class;
        self::$destroyCalls[$class] = (self::$destroyCalls[$class] ?? 0) + 1;
        $key = $class . (isset($alias) ? '@' . $alias : '');
        unset(self::$pool[$key]);
    }

    public function select()
    {
        return new RepositoryQuery($this->owner);
    }

    public function push($row)
    {
        $this->stack[] = $row;
        foreach ($row as $key => $value) {
            $this->{$key} = $value;
        }
        return $row;
    }
}

class Widget_Abstract_Contents extends RepositoryComponent
{
}

class Widget_Abstract_Comments extends RepositoryComponent
{
    public $mail;
    public $author;

    public function push($row)
    {
        if (!isset($row['permalink']) && isset($row['coid'])) {
            $row['permalink'] = 'https://example.test/comment/' . $row['coid'];
        }
        return parent::push($row);
    }
}

class Widget_Abstract_Metas extends RepositoryComponent
{
}

class RepositoryCategoryRelated
{
    public static $rows = array();

    public function toArray($columns)
    {
        return self::$rows;
    }
}

class Widget_Metas_Category_Related
{
    public static function allocWithAlias($cid, $parameters)
    {
        return new RepositoryCategoryRelated();
    }
}

class RepositoryTagRelated
{
    public static $rows = array();
    public static $requests = array();

    public function toArray($columns)
    {
        return self::$rows;
    }
}

class Widget_Metas_Tag_Related
{
    public static function allocWithAlias($cid, $parameters)
    {
        RepositoryTagRelated::$requests[] = array($cid, $parameters);
        return new RepositoryTagRelated();
    }
}

class Typecho_Date
{
    public static function time()
    {
        return 5000;
    }
}

class Utils
{
}

// 主题源码使用 Typecho 1.3 命名空间类名；替身按下划线名声明，再像核心一样建立别名。
class_alias('Typecho_Db', 'Typecho\Db');
class_alias('Widget_Abstract_Contents', 'Widget\Base\Contents');
class_alias('Widget_Abstract_Comments', 'Widget\Base\Comments');
class_alias('Widget_Abstract_Metas', 'Widget\Base\Metas');
class_alias('Widget_Metas_Category_Related', 'Widget\Metas\Category\Related');
class_alias('Widget_Metas_Tag_Related', 'Widget\Metas\Tag\Related');
class_alias('Typecho_Date', 'Typecho\Date');

require_once dirname(__DIR__, 2) . '/libs/Contents.php';

$failures = 0;

function repositoryAssertSame($expected, $actual, $message)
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

Typecho_Db::$componentRows = array(
    'Widget_Abstract_Contents' => array(
        7 => array('cid' => 7, 'title' => '文章 7'),
        8 => array('cid' => 8, 'title' => '上一篇'),
        9 => array('cid' => 9, 'title' => '下一篇')
    ),
    'Widget_Abstract_Comments' => array(
        3 => array('coid' => 3, 'permalink' => 'https://example.test/comment/3'),
        4 => array('coid' => 4, 'permalink' => 'https://example.test/comment/4')
    ),
    'Widget_Abstract_Metas' => array(
        11 => array('mid' => 11, 'type' => 'tag', 'name' => '标签', 'permalink' => '/tag/test'),
        12 => array('mid' => 12, 'type' => 'category', 'name' => '分类', 'permalink' => '/category/test')
    )
);

$globalPost = \Widget\Base\Contents::alloc();
$globalPost->push(array('cid' => 1, 'title' => '全局池文章'));
$globalComment = \Widget\Base\Comments::alloc();
$globalComment->push(array('coid' => 1, 'permalink' => 'https://example.test/comment/global'));
$globalMeta = \Widget\Base\Metas::alloc();
$globalMeta->push(array('mid' => 1, 'name' => '全局池分类'));

$post7 = Contents::getPost(7);
$post8 = Contents::getPost(8);
$missingPost = Contents::getPost(999);
repositoryAssertSame('文章 7', $post7->title, 'getPost 通过内容组件读取并 push');
repositoryAssertSame('上一篇', $post8->title, '连续调用 getPost 读取到各自文章');
repositoryAssertSame(true, $post7 !== $post8, '连续 getPost 返回独立实例，不互相覆盖');
repositoryAssertSame('文章 7', $post7->title, '后续 getPost 不覆盖之前返回的文章实例');
repositoryAssertSame(null, $missingPost->cid, '不存在的文章 ID 返回空组件而不是旧查询残留');
repositoryAssertSame(null, $missingPost->title, '不存在的文章 ID 不泄露前一次查询标题');
repositoryAssertSame('全局池文章', $globalPost->title, 'getPost 不污染全局 Contents 单例池');

$post7Again = Contents::getPost(7);
repositoryAssertSame(true, $post7 !== $post7Again, '重复查询同一 cid 返回独立干净实例');
repositoryAssertSame(1, count($post7Again->stack), '重复查询同一 cid 不累积重复堆栈行');

$comment3 = Contents::getComment(3);
$comment4 = Contents::getComment(4);
$missingComment = Contents::getComment(999);
repositoryAssertSame(
    'https://example.test/comment/3',
    $comment3->permalink,
    'getComment 通过评论组件读取并 push'
);
repositoryAssertSame(true, $comment3 !== $comment4, '连续 getComment 返回独立实例');
repositoryAssertSame('https://example.test/comment/3', $comment3->permalink, '后续 getComment 不覆盖先前实例');
repositoryAssertSame(null, $missingComment->permalink, '不存在的评论 ID 不返回旧查询残留');
repositoryAssertSame('https://example.test/comment/global', $globalComment->permalink, 'getComment 不污染全局 Comments 单例池');

$meta11 = Contents::getMeta(11);
$meta12 = Contents::getMeta(12);
$missingMeta = Contents::getMeta(999);
repositoryAssertSame('标签', $meta11->name, 'getMeta 通过 Meta 组件读取并 push');
repositoryAssertSame(true, $meta11 !== $meta12, '连续 getMeta 返回独立实例');
repositoryAssertSame('标签', $meta11->name, '后续 getMeta 不覆盖先前实例');
repositoryAssertSame(null, $missingMeta->name, '不存在的 Meta ID 不返回旧查询残留');
repositoryAssertSame('全局池分类', $globalMeta->name, 'getMeta 不污染全局 Metas 单例池');

repositoryAssertSame(3, count(RepositoryComponent::$pool), '临时别名实例已释放，对象池仅保留全局单例');

Typecho_Db::$commentRows = array(
    array('coid' => 3, 'mail' => 'a@example.test', 'author' => 'A'),
    array('coid' => 4, 'mail' => 'b@example.test', 'author' => 'B')
);
$queriesBeforeRecent = count(Typecho_Db::$queries);
$recent = Contents::getRecentComments(2);
repositoryAssertSame(2, count($recent), '最近评论保留查询限制和行数');
repositoryAssertSame(1, count(Typecho_Db::$queries) - $queriesBeforeRecent, '最近评论只执行 1 次查询，无 N+1 查询');
repositoryAssertSame('https://example.test/comment/3', $recent[0]['permalink'], '最近评论首条由评论组件生成 permalink');
repositoryAssertSame('https://example.test/comment/4', $recent[1]['permalink'], '最近评论由评论组件生成 permalink');
repositoryAssertSame('https://example.test/comment/global', $globalComment->permalink, '最近评论不污染全局 Comments 单例池');
repositoryAssertSame(3, count(RepositoryComponent::$pool), '最近评论临时别名实例已释放');

$archive = new stdClass();
$archive->cid = 7;
$archive->created = 1000;
$archive->type = 'post';
$queriesBeforePrevNext = count(Typecho_Db::$queries);
Typecho_Db::$contentLookupRows = array(
    array('cid' => 8, 'title' => '上一篇'),
    array('cid' => 9, 'title' => '下一篇'),
    false
);
$prevPost = Contents::thePrev($archive);
$nextPost = Contents::theNext($archive);
repositoryAssertSame('上一篇', $prevPost->title, '上一篇查询后通过文章组件返回');
repositoryAssertSame('下一篇', $nextPost->title, '下一篇查询后通过文章组件返回');
repositoryAssertSame('上一篇', $prevPost->title, '调用 theNext 后先前取得的 thePrev 对象内容保持不变');
repositoryAssertSame(null, Contents::theNext($archive), '没有下一篇时返回 null');
repositoryAssertSame(3, count(Typecho_Db::$queries) - $queriesBeforePrevNext, 'thePrev/theNext 每次只执行 1 次查询');
repositoryAssertSame(3, count(RepositoryComponent::$pool), 'thePrev/theNext 临时别名实例已释放');

$prevLookupQuery = Typecho_Db::$queries[$queriesBeforePrevNext];
$nextLookupQuery = Typecho_Db::$queries[$queriesBeforePrevNext + 1];
repositoryAssertSame(
    array(
        '(table.contents.created < ? OR (table.contents.created = ? AND table.contents.cid < ?))',
        array(1000, 1000, 7)
    ),
    $prevLookupQuery->where[0],
    'thePrev 使用 created + cid 复合条件处理同秒文章'
);
repositoryAssertSame(
    array(
        array('table.contents.created', Typecho_Db::SORT_DESC),
        array('table.contents.cid', Typecho_Db::SORT_DESC)
    ),
    $prevLookupQuery->orders,
    'thePrev 按 created DESC, cid DESC 排序'
);
repositoryAssertSame(
    array(
        '(table.contents.created > ? OR (table.contents.created = ? AND table.contents.cid > ?))',
        array(1000, 1000, 7)
    ),
    $nextLookupQuery->where[0],
    'theNext 使用 created + cid 复合条件处理同秒文章'
);
repositoryAssertSame(
    array('table.contents.created < ?', array(5000)),
    $nextLookupQuery->where[1],
    'theNext 继续过滤未来发布文章'
);
repositoryAssertSame(
    array(
        array('table.contents.created', Typecho_Db::SORT_ASC),
        array('table.contents.cid', Typecho_Db::SORT_ASC)
    ),
    $nextLookupQuery->orders,
    'theNext 按 created ASC, cid ASC 排序'
);

RepositoryTagRelated::$rows = array(
    array('mid' => 11, 'name' => '标签', 'slug' => 'test', 'permalink' => '/tag/test'),
    array('mid' => 13, 'name' => '另一个', 'slug' => 'other', 'permalink' => '/tag/other')
);
$queriesBeforeTags = count(Typecho_Db::$queries);
repositoryAssertSame(
    array(
        array('name' => '标签', 'permalink' => '/tag/test'),
        array('name' => '另一个', 'permalink' => '/tag/other')
    ),
    Contents::getTags(7),
    '标签通过 Typecho Tag Related Widget 读取并只保留名称与链接'
);
repositoryAssertSame(array(array(7, array('cid' => 7))), RepositoryTagRelated::$requests, '标签按文章 cid 一次取出');
repositoryAssertSame($queriesBeforeTags, count(Typecho_Db::$queries), '标签不再按关系逐条查询 Meta');

RepositoryCategoryRelated::$rows = array(
    array('name' => '分类一', 'permalink' => '/category/one'),
    array('name' => '分类二', 'permalink' => '/category/two')
);
repositoryAssertSame(RepositoryCategoryRelated::$rows, Contents::getCategories(7), '分类保留 Typecho Related Widget 顺序');

$oneRowQueries = 0;
foreach (Typecho_Db::$queries as $query) {
    if ($query->owner && $query->limitValue === 1) {
        $oneRowQueries++;
    }
}
repositoryAssertSame(13, $oneRowQueries, '单对象读取全部保留 limit(1)');

if ($failures > 0) {
    fwrite(STDERR, "{$failures} repository contract test(s) failed.\n");
    exit(1);
}

echo "All repository contract tests passed.\n";
