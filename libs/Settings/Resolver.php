<?php
if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

require_once __DIR__ . '/Schema.php';

/**
 * Reads Typecho options and resolves the persisted setting contract.
 */
class VOID_Settings_Resolver
{
    public static function resolve($options = null, $context = array())
    {
        if (null === $options) {
            $options = Helper::options();
        }

        $decodedAdvanced = self::decodeAdvanced($options);
        $theme = self::resolveTheme($options, $decodedAdvanced);
        $advanced = self::resolveAdvanced($decodedAdvanced);
        $settings = array_merge($theme, $advanced);

        if (self::isMobile($context) && array_key_exists('headerModeMobile', $advanced)) {
            $settings['headerMode'] = $advanced['headerModeMobile'];
        }

        $pluginRequirement = $GLOBALS['VOIDPluginREQ'] ?? '';
        $settings['VOIDPlugin'] = class_exists('Utils') && $pluginRequirement !== ''
            ? Utils::hasVOIDPlugin($pluginRequirement)
            : false;

        return $settings;
    }

    /**
     * Reads a migrated theme setting from legacy advance JSON when explicitly allowed by schema.
     */
    public static function resolveLegacyAdvancedValue($options, $key)
    {
        $definition = VOID_Settings_Schema::definition($key);
        if (!is_array($definition) || empty($definition['legacyAdvancedFallback'])) {
            return null;
        }

        $decoded = self::decodeAdvanced($options);
        if (!is_array($decoded) || !array_key_exists($key, $decoded)) {
            return null;
        }

        return self::normalize($decoded[$key], $definition);
    }

    private static function decodeAdvanced($options)
    {
        $raw = self::optionValue($options, 'advance');
        $decoded = is_string($raw) ? json_decode($raw, true) : null;
        return is_array($decoded) ? $decoded : null;
    }

    private static function resolveTheme($options, $decodedAdvanced = null)
    {
        $settings = array();
        foreach (VOID_Settings_Schema::forSource('theme', false) as $key => $definition) {
            if (!$definition['includeInRuntime']) {
                continue;
            }

            $value = self::optionValue($options, $key);
            if (null === $value
                && !empty($definition['legacyAdvancedFallback'])
                && is_array($decodedAdvanced)
                && array_key_exists($key, $decodedAdvanced)) {
                $value = $decodedAdvanced[$key];
            }
            if (null === $value || $value === '') {
                $value = $definition['default'];
            }
            $settings[$key] = self::normalize($value, $definition);
        }
        return $settings;
    }

    private static function resolveAdvanced($decoded)
    {
        $definitions = VOID_Settings_Schema::forSource('advanced', false);
        $settings = array();
        foreach ($definitions as $key => $definition) {
            if ($definition['includeInRuntime'] && null !== $definition['default']) {
                $settings[$key] = self::normalize($definition['default'], $definition);
            }
        }

        if (!is_array($decoded)) {
            return $settings;
        }

        foreach ($decoded as $key => $value) {
            $definition = VOID_Settings_Schema::definition($key);
            if (is_array($definition)) {
                if ($definition['source'] === 'theme' || $definition['retired']) {
                    continue;
                }
                if ($definition['source'] === 'advanced') {
                    if (!$definition['includeInRuntime']) {
                        continue;
                    }
                    $normalized = self::normalize($value, $definition);
                    if ($definition['normalizer'] === 'optionalIntegerEnum' && null === $normalized) {
                        unset($settings[$key]);
                    } else {
                        $settings[$key] = $normalized;
                    }
                    continue;
                }
            }

            // Advanced settings are intentionally extensible for custom templates.
            $settings[$key] = $value;
        }

        return $settings;
    }

    private static function optionValue($options, $key)
    {
        if (!is_object($options)) {
            return null;
        }
        return $options->{$key};
    }

    public static function normalize($value, $definition)
    {
        $normalizer = $definition['normalizer'] ?? 'string';
        $fallback = $definition['default'] ?? null;
        if (isset($definition['compatibilityFallback']) && !is_string($definition['compatibilityFallback'])) {
            $fallback = $definition['compatibilityFallback'];
        }

        return match ($normalizer) {
            'boolean' => self::normalizeBoolean($value, $fallback),
            'colorScheme' => self::normalizeColorScheme($value),
            'integerEnum' => self::normalizeIntegerEnum($value, $definition['allowedValues'], $fallback),
            'optionalIntegerEnum' => self::normalizeIntegerEnum($value, $definition['allowedValues'], null),
            'height' => self::normalizeHeight($value, $fallback),
            'brandFont' => self::normalizeBrandFont($value, $fallback),
            'link' => self::normalizeLinks($value),
            'nav' => self::normalizeNav($value),
            'commentFoldThreshold' => self::normalizeCommentFoldThreshold($value, $fallback),
            'buildTime' => self::normalizeBuildTime($value),
            'nullableString' => null === $value ? null : self::normalizeString($value, null),
            'discard' => null,
            default => self::normalizeString($value, $fallback)
        };
    }

    public static function normalizeColorScheme($value)
    {
        if (is_int($value)) {
            $mode = $value;
        } elseif (is_string($value) && preg_match('/^[123]$/D', $value)) {
            $mode = intval($value);
        } else {
            return 3;
        }

        return in_array($mode, array(1, 2, 3), true) ? $mode : 3;
    }

    private static function normalizeBoolean($value, $fallback)
    {
        if (is_bool($value)) {
            return $value;
        }
        if (is_int($value) && ($value === 0 || $value === 1)) {
            return $value === 1;
        }
        if (is_string($value)) {
            $normalized = strtolower(trim($value));
            if (in_array($normalized, array('1', 'true', 'on', 'yes'), true)) {
                return true;
            }
            if (in_array($normalized, array('0', 'false', 'off', 'no', ''), true)) {
                return false;
            }
        }
        return is_bool($fallback) ? $fallback : false;
    }

    private static function normalizeIntegerEnum($value, $allowedValues, $fallback)
    {
        if (is_int($value)) {
            $candidate = $value;
        } elseif (is_string($value) && preg_match('/^-?[0-9]+$/D', $value)) {
            $candidate = intval($value);
        } else {
            return $fallback;
        }

        return in_array($candidate, $allowedValues, true) ? $candidate : $fallback;
    }

    private static function normalizeString($value, $fallback)
    {
        if (is_string($value)) {
            return $value;
        }
        if (is_scalar($value)) {
            return (string) $value;
        }
        return is_string($fallback) ? $fallback : '';
    }

    public static function normalizeBuildTime($value)
    {
        if (!is_string($value)) {
            return '';
        }
        $trimmed = trim($value);
        if ($trimmed === '') {
            return '';
        }
        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2}))?([Zz]|[+-]\d{2}:\d{2})?)?$/D', $trimmed, $matches)) {
            return '';
        }

        $year = (int) $matches[1];
        $month = (int) $matches[2];
        $day = (int) $matches[3];
        if ($year < 1970 || !checkdate($month, $day, $year)) {
            return '';
        }

        $datePart = $matches[1] . '-' . $matches[2] . '-' . $matches[3];
        if (!isset($matches[4]) || $matches[4] === '') {
            return $datePart . 'T00:00';
        }

        $hour = (int) $matches[4];
        $minute = (int) $matches[5];
        $hasSecond = isset($matches[6]) && $matches[6] !== '';
        $second = $hasSecond ? (int) $matches[6] : 0;
        if ($hour > 23 || $minute > 59 || $second > 59) {
            return '';
        }

        $timezone = isset($matches[7]) ? strtoupper($matches[7]) : '';
        if ($timezone !== '' && $timezone !== 'Z') {
            $offsetHour = (int) substr($timezone, 1, 2);
            $offsetMinute = (int) substr($timezone, 4, 2);
            if ($offsetHour > 23 || $offsetMinute > 59) {
                return '';
            }
        }

        $timePart = $matches[4] . ':' . $matches[5];
        if ($hasSecond) {
            $timePart .= ':' . $matches[6];
        } elseif ($timezone !== '') {
            $timePart .= ':00';
        }

        return $datePart . 'T' . $timePart . $timezone;
    }

    private static function normalizeHeight($value, $fallback)
    {
        if (is_int($value) && $value >= 0) {
            return $value;
        }
        if (is_float($value) && is_finite($value) && $value >= 0) {
            return $value;
        }
        if (is_string($value) && preg_match('/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/D', trim($value))) {
            return strpos($value, '.') === false ? intval($value) : (float) $value;
        }
        return is_string($fallback) || is_numeric($fallback) ? $fallback : '';
    }

    private static function normalizeBrandFont($value, $fallback)
    {
        $defaults = is_array($fallback) ? $fallback : array('src' => '', 'style' => 'normal', 'weight' => 'normal');
        if (!is_array($value)) {
            return $defaults;
        }

        $src = self::normalizeString($value['src'] ?? null, $defaults['src']);
        if ($src !== '' && class_exists('Utils')) {
            $safeSrc = Utils::getSafeHttpUrl($src);
            $src = null === $safeSrc || preg_match('/["<>]/', $safeSrc) ? '' : $safeSrc;
        }
        $style = self::normalizeString($value['style'] ?? null, $defaults['style']);
        if (!in_array(strtolower($style), array('normal', 'italic', 'oblique'), true)) {
            $style = $defaults['style'];
        }
        $weight = self::normalizeString($value['weight'] ?? null, $defaults['weight']);
        if (!preg_match('/^(?:normal|bold|bolder|lighter|[1-9][0-9]{2})$/D', $weight)) {
            $weight = $defaults['weight'];
        }

        $normalized = $value;
        $normalized['src'] = $src;
        $normalized['style'] = strtolower($style);
        $normalized['weight'] = $weight;
        return $normalized;
    }

    private static function normalizeLinks($value)
    {
        if (!is_array($value)) {
            return array();
        }

        $normalized = array();
        foreach ($value as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $normalized[] = array(
                'name' => self::normalizeString($entry['name'] ?? null, ''),
                'icon' => self::normalizeString($entry['icon'] ?? null, ''),
                'href' => self::normalizeString($entry['href'] ?? null, ''),
                'target' => self::normalizeString($entry['target'] ?? null, '_blank')
            );
        }

        return $normalized;
    }

    private static function normalizeNav($value)
    {
        if (!is_array($value)) {
            return array();
        }

        $normalized = array();
        foreach ($value as $group) {
            if (!is_array($group)) {
                continue;
            }

            $items = array();
            foreach (is_array($group['items'] ?? null) ? $group['items'] : array() as $item) {
                if (!is_array($item)) {
                    continue;
                }
                $items[] = array(
                    'link' => self::normalizeString($item['link'] ?? null, ''),
                    'title' => self::normalizeString($item['title'] ?? null, ''),
                    'target' => self::normalizeString($item['target'] ?? null, '_blank')
                );
            }

            $normalized[] = array(
                'name' => self::normalizeString($group['name'] ?? null, ''),
                'items' => $items
            );
        }

        return $normalized;
    }

    private static function normalizeCommentFoldThreshold($value, $fallback)
    {
        if (!is_array($value) || count($value) < 2 || !is_numeric($value[0]) || !is_numeric($value[1])) {
            return $fallback;
        }
        $minimum = (float) $value[0];
        $ratio = (float) $value[1];
        if ($minimum < 0 || $ratio < 0 || !is_finite($minimum) || !is_finite($ratio)) {
            return $fallback;
        }
        return array($minimum == (int) $minimum ? (int) $minimum : $minimum, $ratio);
    }

    private static function isMobile($context)
    {
        if (is_array($context) && array_key_exists('isMobile', $context)) {
            return (bool) $context['isMobile'];
        }
        return class_exists('Utils') ? Utils::isMobile() : false;
    }
}
