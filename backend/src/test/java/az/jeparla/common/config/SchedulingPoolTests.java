package az.jeparla.common.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import az.jeparla.notification.EmailOutboxJob;
import az.jeparla.notification.EmailOutboxRepository;
import az.jeparla.notification.EmailSender;
import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import net.javacrumbs.shedlock.core.DefaultLockingTaskExecutor;
import net.javacrumbs.shedlock.core.LockProvider;
import net.javacrumbs.shedlock.core.LockingTaskExecutor;
import net.javacrumbs.shedlock.core.SimpleLock;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.task.TaskSchedulingAutoConfiguration;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The scheduler of the real application.yml (#537): a job that runs for minutes (an AI provider call) must not hold back
 * the email outbox with its password reset links.
 */
class SchedulingPoolTests {

    /** A job that runs until the test lets it go. */
    static class LongJob {

        final CountDownLatch started = new CountDownLatch(1);
        final CountDownLatch release = new CountDownLatch(1);

        @Scheduled(fixedDelay = 60_000)
        void run() throws InterruptedException {
            started.countDown();
            release.await(30, TimeUnit.SECONDS);
        }
    }

    @Configuration(proxyBeanMethods = false)
    @EnableScheduling
    static class Jobs {

        @Bean
        LongJob longJob() {
            return new LongJob();
        }

        @Bean
        EmailSender emailSender() {
            EmailSender sender = mock(EmailSender.class);
            when(sender.enabled()).thenReturn(true);
            return sender;
        }

        @Bean
        EmailOutboxRepository outbox() {
            EmailOutboxRepository outbox = mock(EmailOutboxRepository.class);
            when(outbox.findDue(any(), any())).thenReturn(List.of());
            return outbox;
        }

        @Bean
        EmailOutboxJob emailOutboxJob(EmailOutboxRepository outbox, EmailSender sender) {
            LockProvider locks = lock -> Optional.of(mock(SimpleLock.class));
            LockingTaskExecutor executor = new DefaultLockingTaskExecutor(locks);
            return new EmailOutboxJob(outbox, sender, new TransactionTemplate(mock(PlatformTransactionManager.class)),
                    executor, Clock.systemUTC());
        }
    }

    private final ApplicationContextRunner context = new ApplicationContextRunner()
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withConfiguration(AutoConfigurations.of(TaskSchedulingAutoConfiguration.class))
            .withUserConfiguration(Jobs.class);

    @Test
    void theEmailOutboxRunsOnTimeWhileAnotherJobIsBusy() {
        context.withPropertyValues("jeparla.notifications.email-cron=* * * * * *").run(app -> {
            LongJob busy = app.getBean(LongJob.class);
            try {
                assertThat(busy.started.await(10, TimeUnit.SECONDS)).isTrue();
                // Whatever ran before the long job started does not count.
                EmailOutboxRepository outbox = app.getBean(EmailOutboxRepository.class);
                clearInvocations(outbox);
                verify(outbox, timeout(5_000).atLeastOnce()).findDue(any(), any());
            } finally {
                busy.release.countDown();
            }
        });
    }

    @Test
    void thePoolIsSmallerThanTheDatabasePool() {
        context.run(app -> {
            int jobs = app.getBean(ThreadPoolTaskScheduler.class).getScheduledThreadPoolExecutor().getCorePoolSize();
            int connections = app.getEnvironment()
                    .getRequiredProperty("spring.datasource.hikari.maximum-pool-size", Integer.class);
            assertThat(jobs).isBetween(2, connections / 2);
        });
    }
}
