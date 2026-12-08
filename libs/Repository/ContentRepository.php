<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

class VOID_Repository_ContentRepository
{
    private static $allocationSequence = 0;

    public static function getPost($cid)
    {
        $db = \Typecho\Db::get();
        $alias = 'void-post-' . $cid . '-' . (++self::$allocationSequence);
        $post = \Widget\Base\Contents::allocWithAlias($alias);
        \Widget\Base\Contents::destroy($alias);
        $db->fetchRow(
            $post->select()->where('cid = ?', $cid)->limit(1),
            array($post, 'push')
        );
        return $post;
    }

    public static function getComment($coid)
    {
        $db = \Typecho\Db::get();
        $alias = 'void-comment-' . $coid . '-' . (++self::$allocationSequence);
        $comment = \Widget\Base\Comments::allocWithAlias($alias);
        \Widget\Base\Comments::destroy($alias);
        $db->fetchRow(
            $comment->select()->where('coid = ?', $coid)->limit(1),
            array($comment, 'push')
        );
        return $comment;
    }

    public static function getMeta($mid)
    {
        $db = \Typecho\Db::get();
        $alias = 'void-meta-' . $mid . '-' . (++self::$allocationSequence);
        $meta = \Widget\Base\Metas::allocWithAlias($alias);
        \Widget\Base\Metas::destroy($alias);
        $db->fetchRow(
            $meta->select()->where('mid = ?', $mid)->limit(1),
            array($meta, 'push')
        );
        return $meta;
    }

    public static function getRecentComments($num)
    {
        $output = array();
        $db = \Typecho\Db::get();
        $rows = $db->fetchAll($db->select()->from('table.comments')
            ->where('table.comments.status = ?', 'approved')
            ->where('type = ?', 'comment')
            ->where('ownerId <> authorId')
            ->order('table.comments.created', \Typecho\Db::SORT_DESC)
            ->limit($num));

        if (empty($rows)) {
            return $output;
        }

        $alias = 'void-recent-comments-' . (++self::$allocationSequence);
        $comment = \Widget\Base\Comments::allocWithAlias($alias);
        try {
            foreach ($rows as $row) {
                $comment->push($row);
                $output[] = array(
                    'permalink' => $comment->permalink,
                    'mail' => $row['mail'],
                    'author' => $row['author'],
                );
            }
        } finally {
            \Widget\Base\Comments::destroy($alias);
        }

        return $output;
    }
}
