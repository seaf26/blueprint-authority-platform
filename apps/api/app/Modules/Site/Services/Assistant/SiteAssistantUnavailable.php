<?php

namespace App\Modules\Site\Services\Assistant;

use RuntimeException;

/** The model could not be reached or returned something unusable. The message never contains prompt data or keys. */
final class SiteAssistantUnavailable extends RuntimeException {}
