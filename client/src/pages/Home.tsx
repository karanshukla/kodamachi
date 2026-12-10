import {
  Anchor,
  Button,
  CopyButton,
  Divider,
  Flex,
  Paper,
  SimpleGrid,
  Skeleton,
  Stack,
  Center,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { IconBrandGithub, IconButterfly, IconClipboard, IconShare } from "@tabler/icons-react";
import React from "react";
import { Link } from "react-router";

import { useSession } from "../api/authService";
import { useSyncMessages } from "../api/messageService";
import { Mascot } from "../components/Mascot";
import { ShortcutList, type Shortcut } from "../components/ShortcutList";
import { APP_DOMAIN, APP_NAME, SOURCE_URL } from "../lib/brand";
import { useTranslations } from "../lib/i18n";
import { usePageTitle } from "../lib/usePageTitle";
import type { Messages } from "../lib/i18n/types";

import * as styles from "./Home.styles";

const shortlinkurl = import.meta.env.VITE_SHORTLINK_URL || "localhost:5173/profile";

function signedOutShortcuts(messages: Messages): Shortcut[] {
  return [
    { label: messages.common.shortcuts.home, hint: "Alt+H" /* i18n-allow */ },
    { label: messages.common.shortcuts.login, hint: "Alt+L" /* i18n-allow */ },
  ];
}

function signedInShortcuts(messages: Messages): Shortcut[] {
  return [
    { label: messages.common.shortcuts.home, hint: "Alt+H" /* i18n-allow */ },
    { label: messages.common.shortcuts.messages, hint: "Alt+M" /* i18n-allow */ },
    { label: messages.common.shortcuts.settings, hint: "Alt+S" /* i18n-allow */ },
    { label: messages.common.shortcuts.focusCycleCards, hint: "Alt+R" /* i18n-allow */ },
    { label: messages.common.shortcuts.navigateCards, hint: "↑ / ↓" /* i18n-allow */ },
  ];
}

function sellingPoints(messages: Messages) {
  return [
    messages.home.sellingPoints.fastAndFree,
    messages.home.sellingPoints.spamProtection,
    messages.home.sellingPoints.openSource,
  ];
}

export default function Home() {
  const messages = useTranslations();
  usePageTitle();
  const { data: sessionData, isLoading } = useSession();
  const syncMessagesMutation = useSyncMessages();
  const isLoggedIn = !!sessionData?.isLoggedIn;

  React.useEffect(() => {
    if (sessionData?.did) {
      syncMessagesMutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionData?.did]);

  return (
    <>
      <Title order={1} mb={8} style={styles.title}>
        {messages.home.title}
      </Title>
      <Text mb="xl" fz={15} c="dimmed" style={styles.subtitle}>
        {messages.home.subtitle}
      </Text>

      {isLoading ? (
        <HeroSkeleton />
      ) : sessionData?.profile ? (
        <WelcomeBack profile={sessionData.profile} />
      ) : (
        <SignedOutHero />
      )}

      <SimpleGrid cols={{ base: 1, sm: 2 }} mt="md">
        <Paper p={22} withBorder>
          <ShortcutList
            title={messages.common.shortcuts.title}
            shortcuts={isLoggedIn ? signedInShortcuts(messages) : signedOutShortcuts(messages)}
          />
        </Paper>

        <Paper p={22} withBorder>
          <Title order={2} style={styles.infoHeading}>
            {messages.home.questionsFeedback}
          </Title>
          <Stack gap="sm">
            <ContactLink
              caption={messages.home.reachOutOnBluesky}
              href={`https://bsky.app/profile/${APP_DOMAIN}`}
              icon={<IconButterfly size={18} />}
            >
              @{APP_DOMAIN}
            </ContactLink>
            <ContactLink
              caption={messages.home.submitAnIssueOnGitHub}
              href={SOURCE_URL}
              icon={<IconBrandGithub size={18} />}
            >
              {messages.home.githubContactLabel}
              {APP_NAME}
            </ContactLink>
            <Divider />
            <Text fz={12} c="dimmed" style={styles.disclaimer}>
              {messages.home.disclaimer}{" "}
              <Anchor component={Link} to="/privacy" inherit style={styles.privacyLink}>
                {messages.home.privacyLink}
              </Anchor>
            </Text>
            <Text fz={12} c="dimmed">
              {messages.home.mascotCredit}
            </Text>
          </Stack>
        </Paper>
      </SimpleGrid>
    </>
  );
}

function HeroSkeleton() {
  return (
    <Paper p="xl" withBorder>
      <Stack gap="lg">
        <Skeleton height={30} width="60%" />
        <Skeleton height={20} />
        <Skeleton height={20} />
        <Center mt="md">
          <Skeleton height={42} width={180} radius="md" />
        </Center>
      </Stack>
    </Paper>
  );
}

interface SessionProfile {
  displayName?: string | null;
  handle?: string;
}

function WelcomeBack({ profile }: { profile: SessionProfile }) {
  const messages = useTranslations();
  const name = profile.displayName || profile.handle;
  const url = `https://${shortlinkurl}/${profile.handle}`;

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: messages.home.shareTitle(APP_NAME), url });
      } catch {
        // share sheet dismissed or unavailable
      }
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
    }
  };

  return (
    <Paper p={{ base: 20, sm: 32 }} withBorder>
      <Flex direction={{ base: "column-reverse", sm: "row" }} align="center" gap={32}>
        <div style={styles.heroCopy}>
          <Text fw={600} fz={24} ta={{ base: "center", sm: "left" }} style={styles.greeting}>
            {messages.home.welcomeBackGreetingPrefix} {name}
          </Text>
          <Flex direction={{ base: "column", sm: "row" }} gap={10} mt={26}>
            <Button component={Link} to="/messages" size="md" radius="md" variant="filled">
              {messages.home.viewYourMessages}
            </Button>
            <SimpleGrid cols={2} spacing={10}>
              <CopyButton value={url}>
                {({ copied, copy }) => (
                  <Tooltip
                    label={copied ? messages.common.copied : messages.home.copyProfileLink}
                    withArrow
                  >
                    <Button
                      onClick={copy}
                      size="md"
                      radius="md"
                      variant="default"
                      fullWidth
                      leftSection={<IconClipboard size={16} />}
                    >
                      {copied ? messages.common.copied : messages.home.copyLinkButton}
                    </Button>
                  </Tooltip>
                )}
              </CopyButton>
              <Button
                size="md"
                radius="md"
                variant="default"
                fullWidth
                leftSection={<IconShare size={16} />}
                onClick={share}
              >
                {messages.common.share}
              </Button>
            </SimpleGrid>
          </Flex>
        </div>
        <Mascot pose="greeting" size={280} style={styles.heroMascot} />
      </Flex>
    </Paper>
  );
}

function SignedOutHero() {
  const messages = useTranslations();
  return (
    <Paper p={{ base: 20, sm: 32 }} withBorder>
      <Flex direction={{ base: "column-reverse", sm: "row" }} align="center" gap={32}>
        <div style={styles.heroCopy}>
          <Stack gap={22}>
            {sellingPoints(messages).map(({ title, body }) => (
              <div key={title} style={styles.sellingPoint}>
                <span style={styles.bullet} aria-hidden />
                <div>
                  <Text fw={600} fz={16}>
                    {title}
                  </Text>
                  <Text c="dimmed" fz={14} style={styles.sellingPointBody}>
                    {body}
                  </Text>
                </div>
              </div>
            ))}
          </Stack>
          <Button component={Link} to="/login" size="md" radius="md" variant="filled" mt={32}>
            {messages.home.getStarted}
          </Button>
        </div>
        <Mascot pose="idle" size={280} style={styles.heroMascot} />
      </Flex>
    </Paper>
  );
}

function ContactLink({
  caption,
  href,
  icon,
  children,
}: {
  caption: string;
  href: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Text fz={13} c="dimmed" mb={3}>
        {caption}
      </Text>
      <a href={href} target="_blank" rel="noopener noreferrer" style={styles.contactLink}>
        {icon} {children}
      </a>
    </div>
  );
}
