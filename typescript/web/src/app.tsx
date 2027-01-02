import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { CONTACTS, rulesPath, threadPath } from "./address";
import { MailBand } from "./band";
import { BlockSender } from "./block";
import { ContactsPage, EditContact } from "./contact";
import { blockedLabel, contactOf, type Draft as ContactDraft, draftFor } from "./contacts";
import type { Message, Person } from "./core";
import { isChanged } from "./draft";
import { dayOn, PickDay } from "./day";
import { NO_FILTERS } from "./filters";
import { enterBox } from "./find";
import { RuleFromEmail } from "./from-email";
import { listen, type PageDeeds } from "./keys";
import { keepLeft, ListPage } from "./list";
import { LabelsMenu } from "./label";
import { listName } from "./labels";
import { ALL, DAY, EVERYTHING, isLabelList, tabOf } from "./lists";
import { ManageLabels } from "./manage";
import { DoneLine, ProblemLine } from "./move";
import { Actions, Band, Button, Says } from "./parts";
import { PickLabels } from "./pick";
import { RulesPage } from "./rule";
import type { LoggedIn, Session } from "./session";
import { Shortcuts } from "./shortcuts";
import type { Side } from "./smooth";
import { ThreadPage } from "./thread";

export function App({ session }: { session: Session }) {
  const screen = useSyncExternalStore(session.subscribe, session.screen);
  const logIn = () => void session.logIn();
  const logOut = () => void session.logOut();
  const tryAgain = () => void session.open();

  switch (screen.name) {
    case "loading":
      return (
        <main>
          <output>Loading…</output>
        </main>
      );
    case "loggedOut":
      return (
        <Card key={screen.name} title="jmail">
          {screen.message !== undefined && (
            <p className="notice" role="alert">
              {screen.message}
            </p>
          )}
          <Actions>
            <Button onPress={logIn}>Log in</Button>
          </Actions>
        </Card>
      );
    case "loggedIn":
      return <Mail screen={screen} session={session} onLogOut={logOut} />;
    case "unreachable":
      return (
        <Card key={screen.name} title="Can't reach jmail" band>
          <Actions>
            <Button onPress={tryAgain}>Try again</Button>
            {screen.canLogOut && (
              <Button onPress={logOut} quiet>
                Log out
              </Button>
            )}
          </Actions>
        </Card>
      );
    case "noAccount":
      return (
        <Card key={screen.name} title="This login has no jmail account" band>
          <Actions>
            <Button onPress={logOut}>Log out</Button>
          </Actions>
        </Card>
      );
  }
}

/** A list, or the thread that is open, or the rules. */
function Mail({
  screen,
  session,
  onLogOut,
}: {
  screen: LoggedIn;
  session: Session;
  onLogOut: () => void;
}) {
  const [leftOf] = useState(keepLeft);
  const [notices, setNotices] = useState<HTMLElement | null>(null);
  const {
    accounts,
    thread,
    rules,
    isContacts,
    list,
    places,
    done,
    refreshing,
    opened,
    unseen,
    onLabels,
  } = screen;
  const { id: listId } = list;
  /** Each search is a list of its own, which starts from its top. */
  const listKey = screen.search ? `${listId}/${screen.search.nth}` : listId;
  const left = useMemo(() => leftOf(listKey), [leftOf, listKey]);
  const all = accounts.flatMap(({ labels }) => labels);
  const ofThread = accounts.find(({ id }) => id === thread?.account);
  /** The dialog over a page of the app. It goes with the page, and doesn't come back with it. */
  const [dialog, setDialog] = useState<
    { account: string; on: string } & (
      | { what: "pick" | "day" | "manage" }
      | { what: "rule"; message: Message }
      | { what: "block"; sender: Person }
      | { what: "contact"; contact: ContactDraft }
    )
  >();
  const page = thread
    ? threadPath(thread)
    : rules
      ? rulesPath(rules)
      : isContacts
        ? CONTACTS
        : listId;
  const isList = !thread && !rules && !isContacts;
  /** The side that the page came from: all others are to the right of the lists, which are in one spot. */
  const [came, setCame] = useState<{ page: string; isList: boolean; side?: Side }>({
    page,
    isList,
  });
  if (came.page !== page) {
    setCame({ page, isList, ...(isList !== came.isList && { side: isList ? "left" : "right" }) });
  }
  const shown = dialog?.on === page ? dialog : undefined;
  if (dialog && !shown) {
    setDialog(undefined);
  }
  const closeDialog = () => setDialog(undefined);
  const contactsNow = ofThread?.contacts;
  const blocked = blockedLabel(ofThread?.labels ?? []);
  const manage = (account: string) => setDialog({ what: "manage", account, on: page });
  const managed = accounts.find(({ id }) => shown?.what === "manage" && id === shown.account);
  /** That the user opened or closed the list of labels, while the list `on` showed. */
  const [menu, setMenu] = useState<{ isOpen: boolean; on: string }>();
  /** The filters of the search box. They go with the login, as this page does. */
  const [isFiltering, setFiltering] = useState(false);
  const [held, setHeld] = useState(NO_FILTERS);
  const isBeside = useSyncExternalStore(watchWidth, isWide);
  // Over the threads it closes when the user goes to another list. Beside them there is room, so it stays as it is.
  const isMenuOpen =
    isList &&
    tabOf(list) === EVERYTHING &&
    (menu && (isBeside || menu.on === listId) ? menu.isOpen : isBeside && isLabelList(list));
  const isCounting = isMenuOpen || managed !== undefined;
  useEffect(() => {
    if (!isCounting) {
      return undefined;
    }
    session.countLabels(true);
    return () => session.countLabels(false);
  }, [isCounting, session]);
  const hasUnsaved = [...screen.drafts.values()].some(isChanged);
  useEffect(() => {
    if (!hasUnsaved) {
      return undefined;
    }
    // The browser asks in its own words whether to leave.
    const warn = (event: Event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsaved]);
  // A list that is left for another starts from its top again, as only its newest page is kept.
  useLayoutEffect(() => () => left.set({ top: 0 }), [left]);
  const canMoveTo = useMemo(
    () => new Set(places.filter((place) => place.canMoveTo).map(({ id }) => id)),
    [places],
  );
  const onPage = useRef<PageDeeds>(null);
  const [isListingKeys, setListingKeys] = useState(false);
  const refresh = () => {
    void session.refresh();
    if (!isList) {
      void session.again();
    }
  };
  /** A phone shows its keyboard only if the box gets the focus during the press itself, so the page can't wait. */
  const goToBox = () => {
    flushSync(() => session.go(ALL.path));
    enterBox();
  };
  const undo = () => {
    if (done?.at) {
      left.set({ path: threadPath(done.at), wanted: isList });
    }
    void session.undo();
  };
  const search = () => {
    if (!enterBox()) {
      goToBox();
    }
  };
  const deeds = useEffectEvent(() => ({
    page: onPage.current,
    waiting: screen.waiting,
    go: session.go,
    undo: () => {
      if (done?.undo) {
        undo();
      }
    },
    search,
    help: () => setListingKeys(true),
  }));
  const { hasKeys } = screen;
  useEffect(() => (hasKeys ? listen(() => deeds()) : undefined), [hasKeys]);
  const listed = ofThread?.page?.threads.find(({ id }) => id === thread?.thread);
  const notes = <Notices screen={screen} session={session} onUndo={undo} />;
  return (
    <>
      <MailBand
        list={rules || isContacts ? undefined : list}
        page={page}
        waiting={screen.waiting}
        isList={isList}
        counts={accounts.flatMap(({ counts }) => counts)}
        refreshing={refreshing}
        updating={screen.updating}
        hasStartingDot={screen.hasStartingDot}
        onGo={session.go}
        hasKeys={hasKeys}
        onSearch={search}
        onKeys={() => setListingKeys(true)}
        onRefresh={refresh}
        onLogOut={onLogOut}
      />
      {thread ? (
        <ThreadPage
          key={threadPath(thread)}
          deeds={onPage}
          open={thread}
          side={came.side}
          subject={listed?.subject}
          list={list}
          name={listName(list, all)}
          now={opened}
          unseen={unseen}
          labels={ofThread?.labels ?? []}
          rules={ofThread?.rules ?? { state: "loading" }}
          day={opened && dayOn([opened], ofThread?.zone, screen.now)}
          canMoveTo={canMoveTo}
          notices={notices}
          onGo={session.go}
          onFlag={() => void session.flag()}
          onLabel={() => setDialog({ what: "pick", account: thread.account, on: page })}
          onList={session.goBack}
          onAgain={() => void session.again()}
          onBody={session.body}
          onLinks={session.links}
          onInSight={session.cameInSight}
          onOlder={() => void session.olderMessages()}
          onTrust={session.trust}
          onUnseen={() => void session.markUnseen()}
          onRule={(message) =>
            setDialog({ what: "rule", account: thread.account, message, on: page })
          }
          senders={
            // What couldn't be got again may say that somebody is blocked who isn't any more.
            contactsNow?.state === "shown" && !contactsNow.isOld
              ? {
                  contacts: contactsNow.contacts,
                  blocked,
                  onBlock: (sender) =>
                    setDialog({ what: "block", account: thread.account, sender, on: page }),
                  onUnblock: (contact, sender, label) =>
                    void session.unblock(thread.account, contact, label, sender),
                  onContact: (sender) =>
                    setDialog({
                      what: "contact",
                      account: thread.account,
                      contact: contactOf(sender.value, contactsNow.contacts) ?? draftFor(sender),
                      on: page,
                    }),
                }
              : undefined
          }
          onMark={(message, seen) => void session.mark(message, seen)}
          onMove={(place) => {
            if (place === DAY.id) {
              setDialog({ what: "day", account: thread.account, on: page });
            } else {
              void session.moveOpen(place);
            }
          }}
        />
      ) : rules ? (
        <RulesPage
          key={page}
          at={rules.at}
          side={came.side}
          back={
            rules.from
              ? { path: threadPath(rules.from), name: "Conversation", onPress: session.goBack }
              : {
                  path: list.path,
                  name: listName(list, all),
                  onPress: () => session.go(list.path),
                }
          }
          accounts={accounts}
          names={screen.ruleNames}
          drafts={screen.drafts}
          starting={screen.starting}
          session={session}
          onAgain={refresh}
        />
      ) : isContacts ? (
        <ContactsPage
          side={came.side}
          back={{
            path: list.path,
            name: listName(list, all),
            onPress: () => session.go(list.path),
          }}
          accounts={accounts}
          session={session}
          onAgain={refresh}
        />
      ) : (
        <ListPage
          key={listKey}
          deeds={onPage}
          list={list}
          side={came.side}
          accounts={accounts}
          now={screen.now}
          refreshing={refreshing}
          failed={screen.failed === list.id}
          canMoveTo={canMoveTo}
          left={left}
          menu={
            <LabelsMenu
              list={list}
              accounts={accounts}
              onLabels={onLabels}
              isOpen={isMenuOpen}
              isBeside={isBeside}
              onToggle={() => setMenu({ isOpen: !isMenuOpen, on: listId })}
              onGo={session.go}
              onManage={manage}
            />
          }
          waiting={screen.waiting}
          sought={screen.search?.wanted}
          places={places.map(({ id }) => id)}
          filtering={{
            isOpen: isFiltering,
            held,
            onToggle: () => setFiltering(!isFiltering),
            onHold: setHeld,
          }}
          onSearch={session.search}
          onClear={() => {
            if (list === ALL) {
              enterBox();
            } else {
              goToBox();
            }
          }}
          onSearchAgain={(account) => void session.searchAgain(account)}
          onSearchBack={(account) => void session.searchBack(account)}
          many={session}
          batches={session}
          onManage={manage}
          onGo={session.go}
          onMove={(at, one, place) => void session.move(at, one, place)}
          onOlder={(account) => void session.older(account)}
          onAgain={refresh}
        />
      )}
      {/* It is always there, as a screen reader says only what changes in it. */}
      <output className="spoken">
        {refreshing ? "Refreshing…" : done && <Says told={done} />}
      </output>
      {/* An open thread puts a notice of its own here, so that none lies over another. */}
      <div className="moved" ref={setNotices}>
        {!managed && notes}
      </div>
      {shown?.what === "pick" && thread && opened && (
        <PickLabels
          labels={ofThread?.labels ?? []}
          threads={[opened]}
          onPicked={(picked) => {
            const { account, thread: id } = thread;
            void session.label({ account, thread: id }, opened, picked);
          }}
          onManage={() => manage(thread.account)}
          onClose={closeDialog}
        />
      )}
      {shown?.what === "rule" && ofThread && opened && (
        <RuleFromEmail
          account={ofThread}
          message={shown.message}
          thread={opened.id}
          names={screen.ruleNames}
          drafts={screen.drafts}
          session={session}
          onClose={closeDialog}
        />
      )}
      {shown?.what === "block" && contactsNow?.state === "shown" && blocked && opened && (
        <BlockSender
          account={shown.account}
          sender={shown.sender}
          label={blocked}
          contacts={contactsNow.contacts}
          canMove={canMoveTo.has("spam") && opened.place !== "spam"}
          session={session}
          onClose={closeDialog}
        />
      )}
      {shown?.what === "contact" && ofThread && (
        <EditContact
          account={shown.account}
          was={shown.contact}
          labels={ofThread.labels}
          title="Add to contacts"
          session={session}
          onClose={closeDialog}
        />
      )}
      {shown?.what === "day" && ofThread && opened && (
        <PickDay
          threads={[opened]}
          zones={[ofThread.zone]}
          onPick={(day) => {
            closeDialog();
            void session.putOffOpen(day);
          }}
          onClose={closeDialog}
        />
      )}
      {isListingKeys && (
        <Shortcuts isOn={hasKeys} onTurn={session.turnKeys} onClose={() => setListingKeys(false)} />
      )}
      {managed && (
        <ManageLabels
          account={managed.id}
          accountName={accounts.length > 1 ? managed.name : undefined}
          labels={managed.labels}
          onLabels={onLabels}
          session={session}
          notices={
            <>
              <output className="spoken">{done && <Says told={done} />}</output>
              <div className="moved">{notes}</div>
            </>
          }
          onClose={closeDialog}
        />
      )}
    </>
  );
}

/** Where the parts of Everything are beside the list, as in app.css. */
const WIDE = "(min-width: 67.5rem)";
const isWide = () => window.matchMedia(WIDE).matches;
function watchWidth(changed: () => void): () => void {
  const width = window.matchMedia(WIDE);
  width.addEventListener("change", changed);
  return () => width.removeEventListener("change", changed);
}

/** What the user did, and what didn't happen, over the bottom of the page or of a dialog. */
function Notices({
  screen: { done, problem },
  session,
  onUndo,
}: {
  screen: LoggedIn;
  session: Session;
  onUndo: () => void;
}) {
  return (
    <>
      {problem && <ProblemLine problem={problem} onClose={session.dismiss} />}
      {done && <DoneLine key={done.nth} done={done} onUndo={onUndo} onEnd={session.forget} />}
    </>
  );
}

/** One screen. Its title gets the focus, so that a screen reader says what is new. */
function Card({
  title,
  band = false,
  children,
}: {
  title: string;
  band?: boolean;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <>
      {band && <Band />}
      <main>
        <div className="card">
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          {children}
        </div>
      </main>
    </>
  );
}
