package com.turismap.admin.controller;

import com.google.cloud.storage.Blob;
import com.google.cloud.storage.BlobId;
import com.google.cloud.storage.BlobInfo;
import com.google.cloud.storage.Bucket;
import com.google.firebase.cloud.StorageClient;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Slf4j
@RestController
@RequestMapping("/api/archivos")
@CrossOrigin(origins = "*")
public class StorageController {

    private static final Set<String> MIME_TYPES_PERMITIDOS = Set.of(
            "image/jpeg",
            "image/png",
            "image/webp"
    );

    private static final Set<String> EXTENSIONES_PERMITIDAS = Set.of(
            ".jpg",
            ".jpeg",
            ".png",
            ".webp"
    );

    private static final Map<String, String> MIME_A_EXTENSION = Map.of(
            "image/jpeg", ".jpg",
            "image/png", ".png",
            "image/webp", ".webp"
    );

    @PostMapping("/subir")
    public ResponseEntity<?> subirImagenes(@RequestParam("archivos") MultipartFile[] archivos) {
        if (archivos == null || archivos.length == 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Debes seleccionar al menos una imagen válida."));
        }

        List<ArchivoValidado> archivosValidados = new ArrayList<>();
        for (MultipartFile archivo : archivos) {
            if (archivo == null || archivo.isEmpty()) {
                continue;
            }

            String contentTypeRaw = archivo.getContentType();
            String contentType = contentTypeRaw == null ? "" : contentTypeRaw.trim().toLowerCase(Locale.ROOT);
            if (!MIME_TYPES_PERMITIDOS.contains(contentType)) {
                return ResponseEntity.badRequest().body(Map.of(
                        "error", "Tipo de archivo no permitido. Solo se aceptan imágenes JPG, PNG o WebP."
                ));
            }

            String extension = resolverExtensionSegura(archivo.getOriginalFilename(), contentType);
            if (extension == null) {
                return ResponseEntity.badRequest().body(Map.of(
                        "error", "Extensión de archivo no permitida. Solo se aceptan .jpg, .jpeg, .png o .webp."
                ));
            }

            archivosValidados.add(new ArchivoValidado(archivo, contentType, extension));
        }

        if (archivosValidados.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "No se recibieron archivos con contenido válido."));
        }

        List<String> urlsPublicas = new ArrayList<>();
        Bucket bucket = StorageClient.getInstance().bucket();

        for (ArchivoValidado item : archivosValidados) {
            try {
                String nombreDestino = "comercios/" + UUID.randomUUID() + item.extension();
                String downloadToken = UUID.randomUUID().toString();

                BlobId blobId = BlobId.of(bucket.getName(), nombreDestino);
                BlobInfo blobInfo = BlobInfo.newBuilder(blobId)
                        .setContentType(item.contentType())
                        .setMetadata(Map.of("firebaseStorageDownloadTokens", downloadToken))
                        .build();

                Blob blob = bucket.getStorage().create(blobInfo, item.archivo().getBytes());
                String bucketReal = (blob.getBucket() != null && !blob.getBucket().isBlank())
                        ? blob.getBucket()
                        : bucket.getName();

                String urlDescarga = String.format(
                        "https://firebasestorage.googleapis.com/v0/b/%s/o/%s?alt=media&token=%s",
                        bucketReal,
                        URLEncoder.encode(nombreDestino, StandardCharsets.UTF_8),
                        URLEncoder.encode(downloadToken, StandardCharsets.UTF_8)
                );

                urlsPublicas.add(urlDescarga);
            } catch (IOException e) {
                log.error("Error al subir archivo a Firebase Storage: {}", e.getMessage());
                return ResponseEntity.internalServerError().body(Map.of("error", "Error al subir el archivo a Storage."));
            }
        }

        return ResponseEntity.ok(urlsPublicas);
    }

    private String resolverExtensionSegura(String nombreOriginal, String contentTypeValidado) {
        if (nombreOriginal == null || nombreOriginal.isBlank()) {
            return MIME_A_EXTENSION.get(contentTypeValidado);
        }

        String limpio = nombreOriginal.trim();
        int ultimoPunto = limpio.lastIndexOf('.');
        if (ultimoPunto < 0) {
            return MIME_A_EXTENSION.get(contentTypeValidado);
        }

        String extension = limpio.substring(ultimoPunto).toLowerCase(Locale.ROOT);
        if (!EXTENSIONES_PERMITIDAS.contains(extension)) {
            return null;
        }
        return extension;
    }

    private record ArchivoValidado(MultipartFile archivo, String contentType, String extension) {
    }
}