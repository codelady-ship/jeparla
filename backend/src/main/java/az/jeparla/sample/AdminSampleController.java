package az.jeparla.sample;

import az.jeparla.merchant.dto.ImageUploadDto;
import az.jeparla.merchant.dto.ImageUploadRequest;
import az.jeparla.sample.dto.AdminSampleStoreDto;
import az.jeparla.sample.dto.SampleImageAttachRequest;
import az.jeparla.sample.dto.SampleImportRequest;
import az.jeparla.sample.dto.SampleImportResult;
import az.jeparla.sample.dto.SampleLinkDto;
import az.jeparla.sample.dto.SampleMatchDto;
import az.jeparla.sample.dto.SampleMatchRequest;
import az.jeparla.sample.dto.SamplePdfDto;
import az.jeparla.sample.dto.SamplePdfRequest;
import az.jeparla.sample.dto.SampleStatusRequest;
import az.jeparla.sample.dto.SampleStoreRequest;
import az.jeparla.sample.dto.SampleTableRequest;
import az.jeparla.sample.dto.SampleVideoAttachRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Sample store pages (#646): ADMIN only, every change audited. */
@RestController
@RequestMapping("/api/v1/admin/sample-stores")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: sample stores", description = "Store pages prepared before the store joins (ADMIN)")
public class AdminSampleController {

    private final AdminSampleService samples;
    private final SampleImportService imports;
    private final SampleIntakeService intake;

    public AdminSampleController(AdminSampleService samples, SampleImportService imports, SampleIntakeService intake) {
        this.samples = samples;
        this.imports = imports;
        this.intake = intake;
    }

    @GetMapping
    @Operation(summary = "Every sample page, hidden ones too, with requests and who took it over")
    public List<AdminSampleStoreDto> list() {
        return samples.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "One sample store by hand; not public yet")
    public AdminSampleStoreDto create(@Valid @RequestBody SampleStoreRequest request) {
        return samples.create(request);
    }

    @PostMapping("/import")
    @Operation(summary = "Import a package, or with dryRun only say what it would change",
            description = "The same package again changes nothing. Answers which photos are still to be uploaded.")
    public SampleImportResult importPackage(@Valid @RequestBody SampleImportRequest request) {
        return imports.run(request);
    }

    @PutMapping("/{id}/status")
    @Operation(summary = "Show the page on the site or hide it")
    public AdminSampleStoreDto show(@PathVariable long id, @Valid @RequestBody SampleStatusRequest request) {
        return samples.show(id, request.open(), Boolean.TRUE.equals(request.draft()));
    }

    @PutMapping("/{id}/products/{productId}/status")
    @Operation(summary = "Show one product on the page or leave it out", description = "An import does not change it back.")
    public AdminSampleStoreDto showProduct(@PathVariable long id, @PathVariable long productId,
            @Valid @RequestBody SampleStatusRequest request) {
        return samples.showProduct(id, productId, request.open());
    }

    @DeleteMapping("/{id}/products/{productId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete one product of the page for good, photos and video included")
    public void deleteProduct(@PathVariable long id, @PathVariable long productId) {
        samples.deleteProduct(id, productId);
    }

    @PostMapping("/intake/match")
    @Operation(summary = "Whether the store of the admin's files is on the site or in the list already")
    public SampleMatchDto match(@Valid @RequestBody SampleMatchRequest request) {
        return intake.match(request);
    }

    @PostMapping("/intake/pdf/uploads")
    @Operation(summary = "Presigned upload URL for one catalog PDF (up to 20 MB)")
    public ImageUploadDto uploadPdf(@Valid @RequestBody ImageUploadRequest request) {
        return intake.uploadPdf(request);
    }

    @PostMapping("/intake/pdf")
    @Operation(summary = "The text and the photos of an uploaded catalog PDF, page by page",
            description = "At most 30 pages and 60 photos. The PDF is deleted; a photo is attached to a product by its key.")
    public SamplePdfDto readPdf(@Valid @RequestBody SamplePdfRequest request) {
        return intake.readPdf(request.key().strip());
    }

    @PostMapping("/intake/table")
    @Operation(summary = "The rows of the first sheet of an Excel file (.xlsx, up to 1 MB, as base64)")
    public List<List<String>> readTable(@Valid @RequestBody SampleTableRequest request) {
        return intake.readTable(request.xlsx());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete the page for good, photos and videos included")
    public void delete(@PathVariable long id) {
        samples.delete(id);
    }

    @PostMapping("/{id}/link")
    @Operation(summary = "A new one-time take-over link; the one before it stops working",
            description = "The link is answered once and is not stored.")
    public SampleLinkDto link(@PathVariable long id) {
        return samples.issueLink(id);
    }

    @DeleteMapping("/{id}/link")
    @Operation(summary = "Revoke the take-over link")
    public AdminSampleStoreDto revokeLink(@PathVariable long id) {
        return samples.revokeLink(id);
    }

    @DeleteMapping("/{id}/requests/{requestId}")
    @Operation(summary = "A request is dealt with: it is deleted")
    public AdminSampleStoreDto closeRequest(@PathVariable long id, @PathVariable long requestId) {
        return samples.closeRequest(id, requestId);
    }

    @PostMapping("/products/{productId}/images/uploads")
    @Operation(summary = "Presigned upload URL for one photo (JPEG, PNG or WebP, up to 15 MB)")
    public ImageUploadDto upload(@PathVariable long productId, @Valid @RequestBody ImageUploadRequest request) {
        return samples.upload(productId, request);
    }

    @PostMapping("/products/{productId}/images")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Attach an uploaded photo after checking the stored file")
    public void attach(@PathVariable long productId, @Valid @RequestBody SampleImageAttachRequest request) {
        samples.attach(productId, request);
    }

    @PostMapping("/products/{productId}/video/uploads")
    @Operation(summary = "Presigned upload URL for the product's video (MP4 or WebM, up to 8 MB and 15 seconds)")
    public ImageUploadDto uploadVideo(@PathVariable long productId, @Valid @RequestBody ImageUploadRequest request) {
        return samples.uploadVideo(productId, request);
    }

    @PostMapping("/products/{productId}/video")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Attach the uploaded video after checking the stored file")
    public void attachVideo(@PathVariable long productId, @Valid @RequestBody SampleVideoAttachRequest request) {
        samples.attachVideo(productId, request);
    }
}
