<?php

namespace App\Modules\Design\Jobs;

use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\Design\Repositories\Contracts\DesignViewerDerivativeRepository;
use App\Modules\Design\Services\Autodesk\AutodeskViewerException;
use App\Modules\Design\Services\Autodesk\AutodeskViewerGateway;
use App\Modules\Design\Services\DesignRevisionViewerEligibility;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Copies one verified private Design file to Autodesk and starts its viewer conversion (spec 300).
 * It runs once per attempt; a failed conversion is retried only when a permitted user asks again.
 */
final class ConvertDesignRevisionForViewer implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 1;

    /** @param string $extension the verified source extension (dwg or dxf); Autodesk reads the format from it */
    public function __construct(public readonly string $derivativeId, public readonly string $extension = '') {}

    public function handle(
        DesignViewerDerivativeRepository $derivatives,
        AutodeskViewerGateway $gateway,
        PrivateEvidenceObjectStore $objects,
    ): void {
        $derivative = $derivatives->findById($this->derivativeId);
        if ($derivative === null || $derivative->status !== 'pending') {
            return;
        }
        if (! $gateway->isConfigured()) {
            $derivatives->markFailed($this->derivativeId, 'not-configured');

            return;
        }

        $stream = $objects->open((string) $derivative->object_version_id, (string) $derivative->checksum_sha256);
        if (! is_resource($stream)) {
            $derivatives->markFailed($this->derivativeId, 'source-unavailable');

            return;
        }

        try {
            $objectKey = $derivative->file_version_id.'-'.substr((string) $derivative->checksum_sha256, 0, 16);
            if (in_array($this->extension, DesignRevisionViewerEligibility::EXTENSIONS, true)) {
                $objectKey .= '.'.$this->extension;
            }
            $urn = $gateway->uploadObject($objectKey, $stream);
            $gateway->startTranslation($urn);
            $derivatives->markTranslating($this->derivativeId, $urn);
        } catch (AutodeskViewerException $exception) {
            Log::warning('Design viewer conversion failed.', ['derivative_id' => $this->derivativeId, 'reason' => $exception->reason]);
            $derivatives->markFailed($this->derivativeId, $exception->reason);
        } catch (Throwable $exception) {
            Log::warning('Design viewer conversion failed.', ['derivative_id' => $this->derivativeId, 'exception' => $exception::class]);
            $derivatives->markFailed($this->derivativeId, 'conversion-error');
        } finally {
            // The upload client may already have closed the stream, so check before closing it again.
            if (is_resource($stream)) { // @phpstan-ignore function.alreadyNarrowedType
                fclose($stream);
            }
        }
    }
}
