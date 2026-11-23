package com.turismap.admin.config;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.cloud.firestore.Firestore;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.cloud.FirestoreClient;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;

import javax.annotation.PostConstruct;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;

@Slf4j
@Configuration
public class FirebaseConfig {

    @Value("${firebase.credentials.file}")
    private String firebaseCredentialsFile;

    @Value("${firebase.project.id}")
    private String firebaseProjectId;

    @Value("${firebase.storage.bucket}")
    private String firebaseStorageBucket;

    @PostConstruct
    public void initializeFirebase() {
        try (InputStream serviceAccount = resolveCredentialsStream()) {
            FirebaseOptions options = FirebaseOptions.builder()
                    .setCredentials(GoogleCredentials.fromStream(serviceAccount))
                    .setProjectId(firebaseProjectId)
                    .setStorageBucket(firebaseStorageBucket)
                    .build();

            if (FirebaseApp.getApps().isEmpty()) {
                FirebaseApp.initializeApp(options);
                log.info("Firebase inicializado exitosamente con Firestore y Storage");
            }

        } catch (IOException e) {
            log.error("Error al inicializar Firebase: {}", e.getMessage());
            throw new RuntimeException("No se pudo inicializar Firebase", e);
        }
    }

    private InputStream resolveCredentialsStream() throws IOException {
        String envCredentialsPath = System.getenv("GOOGLE_APPLICATION_CREDENTIALS");
        if (envCredentialsPath != null && !envCredentialsPath.isBlank()) {
            Path envPath = parseFilePath(envCredentialsPath.trim());
            if (envPath != null && Files.isRegularFile(envPath)) {
                log.info("Cargando credenciales de Firebase desde GOOGLE_APPLICATION_CREDENTIALS");
                return Files.newInputStream(envPath);
            }
            log.warn("GOOGLE_APPLICATION_CREDENTIALS está definida pero el archivo no existe en disco; intentando rutas de respaldo.");
        }

        if (firebaseCredentialsFile != null && !firebaseCredentialsFile.isBlank()) {
            String trimmedPath = firebaseCredentialsFile.trim();
            Path diskPath = parseFilePath(trimmedPath);
            if (diskPath != null && Files.isRegularFile(diskPath)) {
                log.info("Cargando credenciales de Firebase desde ruta en sistema de archivos");
                return Files.newInputStream(diskPath);
            }

            ClassPathResource resource = new ClassPathResource(trimmedPath);
            if (resource.exists()) {
                log.warn("Cargando credenciales de Firebase desde classpath (respaldo local de desarrollo)");
                return resource.getInputStream();
            }
        }

        throw new IOException("No se encontró un archivo válido de credenciales de Firebase en GOOGLE_APPLICATION_CREDENTIALS, disco ni classpath.");
    }

    private Path parseFilePath(String rawPath) {
        try {
            return Path.of(rawPath);
        } catch (InvalidPathException ex) {
            return null;
        }
    }

    @Bean(destroyMethod = "")
    public Firestore firestore() {
        return FirestoreClient.getFirestore();
    }
}