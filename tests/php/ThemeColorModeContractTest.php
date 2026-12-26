<?php

if (!defined('__TYPECHO_ROOT_DIR__')) {
    define('__TYPECHO_ROOT_DIR__', dirname(__DIR__, 2));
}

class ThemeColorTestOptions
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

    public function __isset($name)
    {
        return isset($this->values[$name]);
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

class Typecho_Plugin
{
    public static function export()
    {
        return array('activated' => array());
    }
}

// 主题源码使用 Typecho 1.3 命名空间类名；替身按下划线名声明，再像核心一样建立别名。
class_alias('Typecho_Plugin', 'Typecho\Plugin');

require_once dirname(__DIR__, 2) . '/libs/Utils.php';

$failures = 0;

function themeColorAssertSame($expected, $actual, $message)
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

$GLOBALS['VOIDPluginREQ'] = '1.4.0';

foreach (array('0', '1', '2', '3') as $legacyMode) {
    Helper::$options = new ThemeColorTestOptions(array(
        'colorScheme' => $legacyMode,
        'advance' => json_encode(array(
            'colorScheme' => (int) $legacyMode
        ))
    ));
    $settings = Utils::getVOIDSettings();
    themeColorAssertSame(
        false,
        array_key_exists('colorScheme', $settings),
        'retired colorScheme ' . var_export($legacyMode, true) . ' is filtered from runtime settings'
    );
}

Helper::$options = new ThemeColorTestOptions(array(
    'colorScheme' => '0',
    'feedContentMode' => 'invalid',
    'advance' => json_encode(array(
        'colorScheme' => 2,
        'darkModeTime' => array('start' => 21, 'end' => 6),
        'followSystemColorScheme' => true,
        'bluredLazyload' => true,
        'CDNType' => array('cdn.example' => 'UPYUN'),
        'browserLevelLoadingLazy' => false,
        'headerMode' => 2,
        'lazyload' => false,
        'feedContentMode' => 1
    ))
));

$settings = Utils::getVOIDSettings();
themeColorAssertSame(false, array_key_exists('colorScheme', $settings), 'colorScheme is filtered from runtime settings');
themeColorAssertSame(false, array_key_exists('darkModeTime', $settings), 'darkModeTime is filtered from runtime settings');
themeColorAssertSame(false, array_key_exists('followSystemColorScheme', $settings), 'legacy device flag is filtered from runtime settings');
themeColorAssertSame(false, array_key_exists('bluredLazyload', $settings), 'retired blurred lazy-load flag is filtered from runtime settings');
themeColorAssertSame(false, array_key_exists('CDNType', $settings), 'retired CDN mapping is filtered from runtime settings');
themeColorAssertSame(false, array_key_exists('browserLevelLoadingLazy', $settings), 'retired browser lazy-load selector is filtered from runtime settings');
themeColorAssertSame(2, $settings['headerMode'], 'unrelated advanced settings remain available');
themeColorAssertSame(false, array_key_exists('feedContentMode', $settings), 'retired Feed mode is filtered from runtime settings');
themeColorAssertSame(true, $settings['lazyload'], 'missing public lazy-load setting defaults on and ignores advance override');

Helper::$options = new ThemeColorTestOptions(array(
    'lazyload' => '0',
    'advance' => json_encode(array(
        'browserLevelLoadingLazy' => true,
        'lazyload' => true
    ))
));
$settings = Utils::getVOIDSettings();
themeColorAssertSame(false, array_key_exists('browserLevelLoadingLazy', $settings), 'retired true browser lazy-load selector is also filtered');
themeColorAssertSame(false, $settings['lazyload'], 'public disabled lazy-load setting cannot be overridden by advance JSON');

if ($failures > 0) {
    fwrite(STDERR, "{$failures} theme color contract test(s) failed.\n");
    exit(1);
}

echo "All theme color mode contract tests passed.\n";
