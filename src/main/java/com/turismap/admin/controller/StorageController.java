package com.turismap.admin.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.*;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.*;

@Slf4j
@RestController
@RequestMapping("/api/archivos")
@CrossOrigin(origins = "*")
public class StorageController {

    @Value("${cloudinary.cloud-name:rxxolrbm}")
    private String cloudName;

    @Value("${cloudinary.api-key:}")
    private String apiKey;

    @Value("${cloudinary.api-secret:}")
    private String apiSecret;

    private final RestTemplate restTemplate = new RestTemplate(new JdkClientHttpRequestFactory());
    private final ObjectMapper objectMapper = new ObjectMapper();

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
        if (apiKey.isBlank() || apiSecret.isBlank() || apiKey.startsWith("TU_")) {
            log.error("Credenciales de Cloudinary no configuradas en application.properties");
            return ResponseEntity.internalServerError().body(Map.of(
                    "error", "El servidor no tiene configuradas las credenciales de Cloudinary."
            ));
        }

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
        String uploadUrl = "https://api.cloudinary.com/v1_1/" + cloudName.trim() + "/image/upload";
        String carpetaDestino = "turismap";

        for (ArchivoValidado item : archivosValidados) {
            try {
                long timestamp = Instant.now().getEpochSecond();
                String firma = generarFirmaCloudinary(carpetaDestino, timestamp, apiSecret.trim());
                String nombreArchivo = UUID.randomUUID() + item.extension();

                ByteArrayResource recursoArchivo = new ByteArrayResource(item.archivo().getBytes()) {
                    @Override
                    public String getFilename() {
                        return nombreArchivo;
                    }
                };

                MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
                body.add("file", recursoArchivo);
                body.add("api_key", apiKey.trim());
                body.add("timestamp", String.valueOf(timestamp));
                body.add("folder", carpetaDestino);
                body.add("signature", firma);

                HttpHeaders headers = new HttpHeaders();
                headers.setContentType(MediaType.MULTIPART_FORM_DATA);

                HttpEntity<MultiValueMap<String, Object>> requestEntity = new HttpEntity<>(body, headers);


                ResponseEntity<String> response = restTemplate.postForEntity(uploadUrl, requestEntity, String.class);

                if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                    log.error("Respuesta inesperada de Cloudinary: {}", response.getStatusCode());
                    return ResponseEntity.internalServerError().body(Map.of("error", "Error al subir la imagen a Cloudinary."));
                }

                JsonNode json = objectMapper.readTree(response.getBody());
                String secureUrl = json.path("secure_url").asText("");
                if (secureUrl.isBlank()) {
                    log.error("Cloudinary no devolvió secure_url: {}", response.getBody());
                    return ResponseEntity.internalServerError().body(Map.of("error", "No se obtuvo la URL pública de la imagen."));
                }

                urlsPublicas.add(secureUrl);
            } catch (HttpStatusCodeException e) {
                String bodyError = e.getResponseBodyAsString();
                log.error("Cloudinary rechazó la subida ({}): {}", e.getStatusCode(), bodyError);
                String detalle = "Cloudinary (" + e.getStatusCode().value() + "): " + bodyError;
                try {
                    String msg = objectMapper.readTree(bodyError).path("error").path("message").asText("");
                    if (!msg.isBlank()) {
                        detalle = "Cloudinary: " + msg;
                    }
                } catch (Exception ignored) {
                }
                return ResponseEntity.internalServerError().body(Map.of("error", detalle));
            } catch (IOException e) {
                log.error("Error al procesar archivo para Cloudinary: {}", e.getMessage());
                return ResponseEntity.internalServerError().body(Map.of("error", "Error al procesar el archivo de imagen."));
            } catch (Exception e) {
                log.error("Error al subir archivo a Cloudinary: {}", e.getMessage());
                return ResponseEntity.internalServerError().body(Map.of("error", "Error al subir el archivo a Cloudinary."));
            }
        }

        return ResponseEntity.ok(urlsPublicas);
    }

    private String generarFirmaCloudinary(String folder, long timestamp, String secret) {
        // Cloudinary exige los parámetros ordenados alfabéticamente seguidos del API Secret
        String cadenaAFirmar = "folder=" + folder + "&timestamp=" + timestamp + secret;
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] digest = md.digest(cadenaAFirmar.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (byte b : digest) {
                hex.append(String.format("%02x", b));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("Algoritmo SHA-1 no disponible", e);
        }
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