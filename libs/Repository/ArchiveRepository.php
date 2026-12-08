<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

class VOID_Repository_ArchiveRepository
{
    private static $archiveAllocationSequence = 0;

    public static function getPrevious($archive)
    {
        $db = \Typecho\Db::get();
        $alias = 'void-prev-' . (++self::$archiveAllocationSequence);
        $post = \Widget\Base\Contents::allocWithAlias($alias);
        try {
            $row = $db->fetchRow(
                $post->select()
                    ->where(
                        '(table.contents.created < ? OR (table.contents.created = ? AND table.contents.cid < ?))',
                        $archive->created,
                        $archive->created,
                        $archive->cid
                    )
                    ->where('table.contents.status = ?', 'publish')
                    ->where('table.contents.type = ?', $archive->type)
                    ->where('table.contents.password IS NULL')
                    ->order('table.contents.created', \Typecho\Db::SORT_DESC)
                    ->order('table.contents.cid', \Typecho\Db::SORT_DESC)
                    ->limit(1),
                array($post, 'push')
            );
        } finally {
            \Widget\Base\Contents::destroy($alias);
        }

        return $row ? $post : null;
    }

    public static function getNext($archive)
    {
        $db = \Typecho\Db::get();
        $currentTime = \Typecho\Date::time();
        $alias = 'void-next-' . (++self::$archiveAllocationSequence);
        $post = \Widget\Base\Contents::allocWithAlias($alias);
        try {
            $row = $db->fetchRow(
                $post->select()
                    ->where(
                        '(table.contents.created > ? OR (table.contents.created = ? AND table.contents.cid > ?))',
                        $archive->created,
                        $archive->created,
                        $archive->cid
                    )
                    ->where('table.contents.created < ?', $currentTime)
                    ->where('table.contents.status = ?', 'publish')
                    ->where('table.contents.type = ?', $archive->type)
                    ->where('table.contents.password IS NULL')
                    ->order('table.contents.created', \Typecho\Db::SORT_ASC)
                    ->order('table.contents.cid', \Typecho\Db::SORT_ASC)
                    ->limit(1),
                array($post, 'push')
            );
        } finally {
            \Widget\Base\Contents::destroy($alias);
        }

        return $row ? $post : null;
    }

    public static function getArchives($widget, $excerpt, $settings)
    {
        $db = \Typecho\Db::get();
        $currentTime = (int) Helper::options()->time;
        $hasVOIDPlugin = !empty($settings['VOIDPlugin']);
        $columns = array(
            'table.contents.cid',
            'table.contents.title',
            'table.contents.slug',
            'table.contents.created',
            'table.contents.modified',
            'table.contents.order',
            'table.contents.authorId',
            'table.contents.template',
            'table.contents.type',
            'table.contents.status',
            'table.contents.password',
            'table.contents.commentsNum',
            'table.contents.allowComment',
            'table.contents.allowPing',
            'table.contents.allowFeed',
            'table.contents.parent'
        );
        if ($excerpt) {
            $columns[] = 'table.contents.text';
        }
        if ($hasVOIDPlugin) {
            $columns[] = 'table.contents.wordCount';
        }

        $rows = $db->fetchAll($db->select(...$columns)
            ->from('table.contents')
            ->order('table.contents.created', \Typecho\Db::SORT_DESC)
            ->order('table.contents.cid', \Typecho\Db::SORT_DESC)
            ->where('table.contents.type = ?', 'post')
            ->where('table.contents.status = ?', 'publish')
            ->where('table.contents.created < ?', $currentTime));

        if (empty($rows)) {
            return array();
        }

        $categoriesByPostId = array();
        $postIds = array();
        foreach ($rows as $row) {
            $postIds[(int) $row['cid']] = true;
        }

        $categoryRows = array();
        $categoriesByMid = array();
        $categoryWidget = \Widget\Metas\Category\Rows::alloc();
        while ($categoryWidget->next()) {
            $category = array(
                'mid' => (int) $categoryWidget->mid,
                'name' => $categoryWidget->name,
                'slug' => $categoryWidget->slug,
                'description' => $categoryWidget->description,
                'order' => (int) $categoryWidget->order,
                'parent' => (int) $categoryWidget->parent,
                'count' => (int) $categoryWidget->count,
                'permalink' => $categoryWidget->permalink
            );
            $categoryRows[] = $category;
            $categoriesByMid[$category['mid']] = $category;
        }

        $relationshipRows = $db->fetchAll($db->select(
            'table.relationships.cid',
            'table.relationships.mid'
        )->from('table.relationships')
            ->where('table.relationships.cid IN ?', array_keys($postIds)));
        $relatedPostIdsByMid = array();
        foreach ($relationshipRows as $relationship) {
            $cid = (int) $relationship['cid'];
            $mid = (int) $relationship['mid'];
            if (isset($postIds[$cid]) && isset($categoriesByMid[$mid])) {
                $relatedPostIdsByMid[$mid][] = $cid;
            }
        }

        foreach ($categoryRows as $category) {
            $mid = $category['mid'];
            if (empty($relatedPostIdsByMid[$mid])) {
                continue;
            }

            foreach ($relatedPostIdsByMid[$mid] as $cid) {
                $categoriesByPostId[$cid][] = $category;
            }
        }

        $archives = array();
        $postAlias = 'void-archives-' . (++self::$archiveAllocationSequence);
        $post = \Widget\Base\Contents::allocWithAlias($postAlias);
        \Widget\Base\Contents::destroy($postAlias);
        foreach ($rows as $row) {
            $cid = (int) $row['cid'];
            $created = (int) $row['created'];
            $categories = isset($categoriesByPostId[$cid])
                ? $categoriesByPostId[$cid] : array();

            // 由 Typecho 1.3 的 #categories 缓存接收批量查询结果，避免每篇文章再查分类。
            $row['#categories'] = $categories;
            if (!$excerpt && !array_key_exists('text', $row)) {
                $row['text'] = '';
            }
            $row = $post->push($row);
            $date = new \Typecho\Date($created);
            $item = array(
                'cid' => $cid,
                'created' => $created,
                'dateLabel' => $date->format('m-d'),
                'title' => $post->title,
                'permalink' => $post->permalink,
                'categories' => $categories
            );

            if ($hasVOIDPlugin && array_key_exists('wordCount', $row)) {
                $item['words'] = (int) $row['wordCount'];
            }

            if ($excerpt) {
                $item['excerpt'] = \Typecho\Common::subStr((string) $post->plainExcerpt, 0, 30, '...');
            }
            $archives[$date->format('Y')][] = $item;
        }
        return $archives;
    }

    public static function getTags($cid)
    {
        $rows = \Widget\Metas\Tag\Related::allocWithAlias($cid, array('cid' => $cid))
            ->toArray(array('name', 'permalink'));

        $metas = array();
        foreach ($rows as $row) {
            $metas[] = array(
                'name' => $row['name'],
                'permalink' => $row['permalink']
            );
        }
        return $metas;
    }

    public static function getCategories($cid)
    {
        $rows = \Widget\Metas\Category\Related::allocWithAlias($cid, array('cid' => $cid))
            ->toArray(array('name', 'permalink'));

        $metas = array();
        foreach ($rows as $row) {
            $metas[] = array(
                'name' => $row['name'],
                'permalink' => $row['permalink']
            );
        }
        return $metas;
    }
}
