<?php

namespace Tests\Feature\Foundation;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class ApiRouteOpenApiInventoryTest extends TestCase
{
    public function test_committed_public_api_inventory_matches_laravel_routes(): void
    {
        self::assertSame($this->publicApiRoutes(), $this->committedInventory());
    }

    /** @return list<array{method: string, uri: string, name: string}> */
    private function publicApiRoutes(): array
    {
        $routes = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $uri = $route->uri();
            if (! str_starts_with($uri, 'api/v1/') || preg_match('#(^|/)(oauth|bff|storage)(/|$)#', $uri) === 1) {
                continue;
            }
            foreach ($route->methods() as $method) {
                if (! in_array($method, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], true)) {
                    continue;
                }
                $routes[] = ['method' => $method, 'uri' => $uri, 'name' => $route->getName() ?? 'unnamed'];
            }
        }
        usort($routes, static fn (array $left, array $right): int => strcmp($left['method'], $right['method']) ?: strcmp($left['uri'], $right['uri']));

        return $routes;
    }

    /** @return list<array{method: string, uri: string, name: string}> */
    private function committedInventory(): array
    {
        $path = dirname(base_path(), 2).'/contracts/fixtures/api-route-inventory.fixture.json';
        $decoded = json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);

        return $decoded['routes'];
    }
}
