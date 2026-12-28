plugins {
    java
    id("org.springframework.boot") version "4.2.1"
    id("io.spring.dependency-management") version "1.1.7"
}

group = "az.jeparla"
version = "0.0.1-SNAPSHOT"
description = "Jeparla REST API"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(21)
    }
}

repositories {
    mavenCentral()
}

// springdoc-openapi 3.x targets Spring Boot 4; 3.2.0 is built against Boot 4.1.2.
val springdocVersion = "3.3.1"
// ShedLock 7.x targets Spring Framework 7 / Boot 4.
val shedlockVersion = "7.13.0"
// AWS SDK v2 for S3-compatible storage (Cloudflare R2, MinIO locally): presigned uploads and object checks (#39).
val awsSdkVersion = "2.61.7"
// QR code of the store share link as SVG (#100): Nayuki's encoder, MIT, one 38 KB jar without dependencies.
val qrcodegenVersion = "1.8.0"

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-ui:$springdocVersion")
    // PostgreSQL + Flyway migrations at startup (#32); JPA entities are validated against them (#33).
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
    // Auth (#34): Spring Security, JWT access tokens (resource server, HS256 via Nimbus), and Redis
    // for the rate-limit counters (the API falls back to in-memory counters when Redis is down).
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-security-oauth2-resource-server")
    implementation("org.springframework.boot:spring-boot-starter-data-redis")
    // Short-lived in-process cache of search rankings and suggestions (#151); version from the Boot BOM.
    implementation("com.github.ben-manes.caffeine:caffeine")
    // Daily metal price job (#44): one run across instances (ShedLock, JDBC lock table from V12).
    implementation("net.javacrumbs.shedlock:shedlock-core:$shedlockVersion")
    implementation("net.javacrumbs.shedlock:shedlock-provider-jdbc-template:$shedlockVersion")
    // Product image uploads (#39): presigned PUT URLs, then HEAD and a ranged GET to check the stored file.
    // The JDK URLConnection client only: no Netty or Apache HTTP client on the classpath.
    implementation(platform("software.amazon.awssdk:bom:$awsSdkVersion"))
    implementation("software.amazon.awssdk:s3") {
        exclude(group = "software.amazon.awssdk", module = "netty-nio-client")
        exclude(group = "software.amazon.awssdk", module = "apache-client")
        exclude(group = "software.amazon.awssdk", module = "apache5-client")
    }
    implementation("software.amazon.awssdk:url-connection-client")
    // Email outbox (#131): plain-text mail through any SMTP relay (provider in docs/deploy.md, keys in env only).
    implementation("org.springframework.boot:spring-boot-starter-mail")
    // Error tracking (#56): Sentry Free. Off unless SENTRY_DSN is set (env only); no personal data is sent.
    implementation("io.sentry:sentry-spring-boot-4-starter:8.69.1")
    // Store share link QR code, rendered as SVG on the server so the frontend ships no QR library (#100).
    implementation("io.nayuki:qrcodegen:$qrcodegenVersion")
    // Catalog PDF import (#129): only embedded images and text are read; PDFBox runs no JavaScript or actions.
    implementation("org.apache.pdfbox:pdfbox:3.0.8")
    // Excel (.xlsx) product import and template (#109): Apache POI, Apache-2.0. Only cell values are read; formulas
    // are not evaluated, macros and external links are ignored, and zip bombs are refused (XlsxTable).
    implementation("org.apache.poi:poi-ooxml:6.0.1")
    // Local image models on the API's CPU (#119 studio look, #163 search by photo): ONNX Runtime, MIT. The jar
    // carries the native CPU library for linux-aarch64 (the Oracle ARM VM) and x64. Model files are not in the
    // repository: they are downloaded on first start from a pinned URL and checked by SHA-256 (OnnxModelFile).
    implementation("com.microsoft.onnxruntime:onnxruntime:1.32.0")
    // WebP decoding for ImageIO (seller photos may be WebP): TwelveMonkeys, BSD-3-Clause, pure Java.
    implementation("com.twelvemonkeys.imageio:imageio-webp:3.15.3")

    annotationProcessor("org.springframework.boot:spring-boot-configuration-processor")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testImplementation("org.springframework.security:spring-security-test")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<JavaCompile> {
    options.encoding = "UTF-8"
    options.compilerArgs.add("-parameters")
}

tasks.test {
    useJUnitPlatform()
    maxHeapSize = "768m"
    // Print every test with its result, so CI logs show that the Testcontainers tests ran
    // (they are skipped on machines without Docker).
    testLogging {
        events("passed", "skipped", "failed")
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
    }
}

// The studio look pipeline (#119) on local files, e.g. the demo photos: StudioLookCli explains the arguments.
tasks.register<JavaExec>("studioLook") {
    group = "application"
    description = "Runs the STUDIO_LOOK processor (#119) on local photos"
    classpath = sourceSets["main"].runtimeClasspath
    mainClass = "az.jeparla.ai.studio.StudioLookCli"
    maxHeapSize = "2g"
}

// The automatic product clip on local photos: ProductClipCli explains the arguments.
tasks.register<JavaExec>("productClip") {
    group = "application"
    description = "Makes the automatic 15 second clip (#516) from local photos"
    classpath = sourceSets["main"].runtimeClasspath
    mainClass = "az.jeparla.clip.ProductClipCli"
    maxHeapSize = "2g"
}

// Skin masks of local photos (#672): SkinMaskCli explains the arguments.
tasks.register<JavaExec>("skinMask") {
    group = "application"
    description = "Finds the skin in local photos of a model (#672)"
    classpath = sourceSets["main"].runtimeClasspath
    mainClass = "az.jeparla.skin.SkinMaskCli"
    maxHeapSize = "1g"
}

tasks.bootJar {
    archiveFileName = "jeparla-backend.jar"
}

tasks.jar {
    // Only the executable boot jar is built.
    enabled = false
}
