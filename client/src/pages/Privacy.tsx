import { Anchor, Paper, Stack, Text, Title } from "@mantine/core";

import { APP_DOMAIN, APP_NAME, SOURCE_URL } from "../lib/brand";
import { useTranslations } from "../lib/i18n";
import { usePageTitle } from "../lib/usePageTitle";

import * as styles from "./Privacy.styles";

const BLUESKY_PRIVACY_POLICY = "https://bsky.social/about/support/privacy-policy";

export default function Privacy() {
  const t = useTranslations().privacyPage;
  usePageTitle(t.title);
  const sections = [t.signingIn, t.asking, t.inbox, t.notifications, t.deleting];

  return (
    <Paper p="xl" withBorder style={styles.page}>
      <Stack gap="lg">
        <div>
          <Title order={1}>{t.title}</Title>
          <Text size="sm" c="dimmed" mt={4}>
            {t.updated}
          </Text>
        </div>
        <Text style={styles.body}>{t.intro(APP_NAME)}</Text>

        {sections.map((section) => (
          <section key={section.heading}>
            <Title order={2} fz="lg" mb={6}>
              {section.heading}
            </Title>
            <Text style={styles.body}>{section.body(APP_NAME)}</Text>
          </section>
        ))}

        <section>
          <Title order={2} fz="lg" mb={6}>
            {t.bluesky.heading}
          </Title>
          <Text style={styles.body}>
            {t.bluesky.body}{" "}
            <Anchor
              href={BLUESKY_PRIVACY_POLICY}
              target="_blank"
              rel="noopener noreferrer"
              style={styles.anchor}
            >
              {t.bluesky.policyLink}
            </Anchor>
          </Text>
        </section>

        <section>
          <Title order={2} fz="lg" mb={6}>
            {t.questions.heading}
          </Title>
          <Text style={styles.body}>
            {t.questions.askOnBluesky}{" "}
            <Anchor
              href={`https://bsky.app/profile/${APP_DOMAIN}`}
              target="_blank"
              rel="noopener noreferrer"
              style={styles.anchor}
            >
              @{APP_DOMAIN}
            </Anchor>
            {", "}
            {t.questions.orOpenAnIssue}{" "}
            <Anchor
              href={SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={styles.anchor}
            >
              {t.questions.githubLink}
            </Anchor>
            .
          </Text>
          <Text style={styles.body} mt="sm">
            {t.questions.changes}
          </Text>
        </section>
      </Stack>
    </Paper>
  );
}
