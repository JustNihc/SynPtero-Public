<?php

declare(strict_types=1);

namespace SynPtero;

use Pterodactyl\Extensions\ExtensionProvider;

class SynPteroProvider extends ExtensionProvider
{
    public function boot(): void
    {
        $this->registerApiRoutes();
    }
}
