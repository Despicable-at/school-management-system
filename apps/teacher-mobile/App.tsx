import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Easing, Image, KeyboardAvoidingView, Modal,
  Platform, Pressable, RefreshControl, SafeAreaView, ScrollView, StatusBar,
  StyleProp, StyleSheet, Text, TextInput, View, ViewStyle,
} from 'react-native';
import { api, clearToken, readToken, saveToken, type Student, type Subject, type TeacherClass } from './src/api';

type User = { id: string; fullName: string; email: string; role: string };
type Tab = 'home' | 'classes' | 'marks' | 'profile';
type EntryMode = 'continuous' | 'exam' | 'report';
type Category = 'class_exercise' | 'assignment' | 'quiz' | 'project' | 'test' | 'other';
type ReportCard = {
  id: string; student_id: string; first_name: string; middle_name?: string; last_name: string;
  admission_number: string; status: string; attendance_present: number | null; attendance_total: number | null;
  conduct?: string; attitude?: string; interest?: string; class_teacher_remarks?: string;
  grading_review_required: boolean; grading_review_note?: string;
};
type ReportDraft = {
  attendancePresent: string; attendanceTotal: string; conduct: string; attitude: string;
  interest: string; classTeacherRemarks: string;
};
type FieldProps = {
  label: string; value: string; onChangeText: (value: string) => void; placeholder?: string;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'number-pad' | 'decimal-pad';
  secureTextEntry?: boolean; autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
};

const androidStatusBarInsetStyle = Platform.OS === 'android'
  ? { paddingTop: StatusBar.currentHeight || 24 }
  : undefined;

const C = {
  canvas: '#F6F6F4', paper: '#FFFFFF', ink: '#171A18', muted: '#777F79', line: '#E8EAE6',
  forest: '#174B3B', deep: '#103729', leaf: '#2F805F', gold: '#D4AA50', mint: '#CDE9DD',
  mintStrong: '#A9D8C5', pink: '#F8D8E8', butter: '#F1EBCB', blue: '#DCECF1',
  lavender: '#E9E3F1', red: '#A6423B', softGreen: '#EDF5EF', white: '#FFFFFF',
};
const categories: { key: Category; label: string }[] = [
  { key: 'class_exercise', label: 'Class exercise' }, { key: 'assignment', label: 'Assignment' },
  { key: 'quiz', label: 'Quiz' }, { key: 'project', label: 'Project' },
  { key: 'test', label: 'Test' }, { key: 'other', label: 'Other' },
];
const tabs: { key: Tab; label: string; glyph: string }[] = [
  { key: 'home', label: 'Home', glyph: '⌂' },
  { key: 'classes', label: 'Classes', glyph: '▦' },
  { key: 'marks', label: 'Marks', glyph: '✓' },
  { key: 'profile', label: 'Profile', glyph: '◉' },
];
const emptyDraft = (): ReportDraft => ({ attendancePresent: '', attendanceTotal: '', conduct: '', attitude: '', interest: '', classTeacherRemarks: '' });

function initials(name?: string) {
  return name?.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'GL';
}

function Brand({ small = false, light = false }: { small?: boolean; light?: boolean }) {
  return <View style={styles.brandRow}>
    <Image source={require('./assets/green-leaf-school-logo.png')} style={[styles.brandLogo, small && styles.brandLogoSmall]} resizeMode="contain" />
    <View>
      <Text style={[styles.brandName, small && styles.brandNameSmall, light && styles.brandNameLight]}>GREEN LEAF SCHOOL</Text>
      <Text style={[styles.brandSub, light && styles.brandSubLight]}>TEACHER WORKSPACE</Text>
    </View>
  </View>;
}

function AppButton({ label, onPress, disabled = false, secondary = false, loading = false }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; loading?: boolean;
}) {
  return <Pressable onPress={onPress} disabled={disabled || loading}
    style={({ pressed }) => [styles.button, secondary && styles.buttonSecondary, (disabled || loading) && styles.buttonDisabled, pressed && !disabled && !loading && styles.buttonPressed]}>
    {loading ? <ActivityIndicator color={secondary ? C.forest : C.white} size="small" /> : <Text style={[styles.buttonText, secondary && styles.buttonSecondaryText]}>{label}</Text>}
  </Pressable>;
}

function Field({ label, value, onChangeText, placeholder, keyboardType = 'default', secureTextEntry = false, autoCapitalize = 'sentences' }: FieldProps) {
  return <View style={styles.field}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#A5ADA7"
      keyboardType={keyboardType} secureTextEntry={secureTextEntry} autoCapitalize={autoCapitalize}
      autoCorrect={false} style={styles.input} />
  </View>;
}

function Notice({ message, retry }: { message: string; retry?: () => void }) {
  return <View style={styles.errorNotice}>
    <Text style={styles.errorText}>{message}</Text>
    {retry && <Pressable onPress={retry} hitSlop={8}><Text style={styles.retryText}>Try again</Text></Pressable>}
  </View>;
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return <View style={styles.emptyState}>
    <View style={styles.emptyLogoWrap}><Image source={require('./assets/green-leaf-school-logo.png')} style={styles.emptyLogo} resizeMode="contain" /></View>
    <Text style={styles.emptyTitle}>{title}</Text>
    <Text style={styles.emptyBody}>{body}</Text>
  </View>;
}

function Entrance({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const offset = useRef(new Animated.Value(15)).current;
  const scale = useRef(new Animated.Value(0.985)).current;
  useEffect(() => {
    const animation = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 420, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(offset, { toValue: 0, delay, damping: 18, stiffness: 125, mass: 0.7, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, delay, damping: 18, stiffness: 125, mass: 0.7, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [delay, offset, opacity, scale]);
  return <Animated.View style={[style, { opacity, transform: [{ translateY: offset }, { scale }] }]}>{children}</Animated.View>;
}

function SkeletonBlock({ width = '100%', height = 16, radius = 12, style }: {
  width?: number | `${number}%`; height?: number; radius?: number; style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.9, duration: 650, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0.42, duration: 650, useNativeDriver: true }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: '#E8ECE7', opacity }, style]} />;
}

function SkeletonCard() {
  return <View style={styles.skeletonCard}>
    <SkeletonBlock width={48} height={48} radius={18} />
    <View style={{ flex: 1, gap: 9 }}>
      <SkeletonBlock width="62%" height={12} radius={8} />
      <SkeletonBlock width="42%" height={9} radius={8} />
      <SkeletonBlock width="26%" height={8} radius={8} />
    </View>
  </View>;
}

function ClassCard({ item, onPress, index = 0 }: { item: TeacherClass; onPress: () => void; index?: number }) {
  const initialsByLevel = item.level_code === 'JHS' ? 'J' : item.level_code === 'PRIMARY' ? 'P' : item.level_code === 'NURSERY' ? 'N' : 'C';
  const palettes = [C.mint, C.pink, C.butter, C.blue, C.lavender];
  return <Entrance delay={index * 65}>
    <Pressable onPress={onPress} style={({ pressed }) => [styles.classCard, pressed && styles.cardPressed]}>
      <View style={[styles.classCardIcon, { backgroundColor: palettes[index % palettes.length] }]}><Text style={styles.classCardIconText}>{initialsByLevel}</Text></View>
      <View style={styles.classCardBody}>
        <Text style={styles.classCardName}>{item.name}{item.stream ? ` · ${item.stream}` : ''}</Text>
        <Text style={styles.classCardMeta}>{item.level}{item.is_class_teacher ? '  ·  Class teacher' : ''}</Text>
        <Text style={styles.classCardStudents}>{item.student_count} learners</Text>
      </View>
      <View style={styles.cardArrow}><Text style={styles.cardArrowText}>›</Text></View>
    </Pressable>
  </Entrance>;
}

function LaunchSplash({ onFinish, waiting }: { onFinish: () => void; waiting: boolean }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.72)).current;
  const rotate = useRef(new Animated.Value(-1)).current;
  const halo = useRef(new Animated.Value(0.7)).current;
  useEffect(() => {
    const animation = Animated.sequence([
      Animated.delay(120),
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 720, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1, damping: 12, stiffness: 105, mass: 0.8, useNativeDriver: true }),
        Animated.timing(rotate, { toValue: 0, duration: 780, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(halo, { toValue: 1, duration: 820, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.delay(360),
    ]);
    animation.start(({ finished }) => { if (finished) onFinish(); });
    return () => animation.stop();
  }, [halo, onFinish, opacity, rotate, scale]);
  const rotation = rotate.interpolate({ inputRange: [-1, 0], outputRange: ['-8deg', '0deg'] });
  return <SafeAreaView style={[styles.splashScreen, androidStatusBarInsetStyle]}>
    <StatusBar barStyle="dark-content" />
    <View style={styles.splashDecorOne} /><View style={styles.splashDecorTwo} /><View style={styles.splashDecorThree} />
    <View style={styles.splashContent}>
      <Animated.View style={[styles.splashHalo, { opacity: halo, transform: [{ scale: halo }] }]} />
      <Animated.Image source={require('./assets/green-leaf-school-logo.png')} resizeMode="contain"
        style={[styles.splashLogo, { opacity, transform: [{ scale }, { rotate: rotation }] }]} />
      <Text style={styles.splashName}>GREEN LEAF SCHOOL</Text>
      <Text style={styles.splashWorkspace}>TEACHER WORKSPACE</Text>
    </View>
    <View style={styles.splashFooter}>
      {waiting ? <ActivityIndicator size="small" color={C.leaf} /> : <View style={styles.splashDot} />}
      <Text style={styles.splashMotto}>Faith and determination.</Text>
    </View>
  </SafeAreaView>;
}

function BrandAvatar({ name, onPress }: { name?: string; onPress?: () => void }) {
  return <Pressable onPress={onPress} style={styles.headerAvatar}>
    <Text style={styles.headerAvatarText}>{initials(name)}</Text>
  </Pressable>;
}

export default function App() {
  const [bootstrapReady, setBootstrapReady] = useState(false);
  const [splashFinished, setSplashFinished] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [classesLoading, setClassesLoading] = useState(false);
  const [globalError, setGlobalError] = useState('');
  const [selectedClass, setSelectedClass] = useState<TeacherClass | null>(null);
  const [classDetailsLoading, setClassDetailsLoading] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [entryMode, setEntryMode] = useState<EntryMode>('continuous');
  const [assessmentTitle, setAssessmentTitle] = useState('');
  const [category, setCategory] = useState<Category>('class_exercise');
  const [maximumScore, setMaximumScore] = useState('20');
  const [weightPoints, setWeightPoints] = useState('10');
  const [scoreValues, setScoreValues] = useState<Record<string, string>>({});
  const [savingScores, setSavingScores] = useState(false);
  const [marksError, setMarksError] = useState('');
  const [reportCards, setReportCards] = useState<ReportCard[]>([]);
  const [reportDrafts, setReportDrafts] = useState<Record<string, ReportDraft>>({});
  const [reportsLoading, setReportsLoading] = useState(false);
  const [expandedReportId, setExpandedReportId] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const selectedSubjectName = useMemo(() => subjects.find((subject) => subject.id === selectedSubject)?.name || '', [subjects, selectedSubject]);
  const onSplashFinish = useCallback(() => setSplashFinished(true), []);
  const pageOpacity = useRef(new Animated.Value(1)).current;
  const pageOffset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let mounted = true;
    const bootstrap = async () => {
      try {
        const token = await readToken();
        if (token) {
          const session = await api<{ user: User }>('/auth/me');
          if (session.user.role === 'teacher') { setUser(session.user); setSignedIn(true); }
          else await clearToken();
        }
      } catch { await clearToken(); }
      finally { if (mounted) setBootstrapReady(true); }
    };
    void bootstrap();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    pageOpacity.setValue(0);
    pageOffset.setValue(13);
    const animation = Animated.parallel([
      Animated.timing(pageOpacity, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(pageOffset, { toValue: 0, damping: 20, stiffness: 145, mass: 0.75, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [entryMode, pageOffset, pageOpacity, selectedClass?.id, tab]);

  const loadClasses = useCallback(async () => {
    setClassesLoading(true); setGlobalError('');
    try { const result = await api<{ classes: TeacherClass[] }>('/teacher/classes'); setClasses(result.classes); }
    catch (error) { setGlobalError(error instanceof Error ? error.message : 'Could not load your classes.'); }
    finally { setClassesLoading(false); }
  }, []);
  useEffect(() => { if (signedIn) void loadClasses(); }, [signedIn, loadClasses]);

  async function signIn() {
    setSigningIn(true); setLoginError('');
    try {
      const result = await api<{ token: string; user: User }>('/auth/login', { method: 'POST', body: JSON.stringify({ email: email.trim(), password }) });
      if (result.user.role !== 'teacher') throw new Error('This app is for teacher accounts. Please use your assigned teacher login.');
      await saveToken(result.token); setUser(result.user); setSignedIn(true); setPassword('');
    } catch (error) { setLoginError(error instanceof Error ? error.message : 'Unable to sign in.'); }
    finally { setSigningIn(false); }
  }

  async function signOut() {
    await clearToken(); setSignedIn(false); setUser(null); setClasses([]); setSelectedClass(null);
    setStudents([]); setSubjects([]); setReportCards([]); setReportDrafts({}); setTab('home'); setPassword(''); setDrawerOpen(false);
  }

  async function openClass(item: TeacherClass) {
    setSelectedClass(item); setEntryMode('continuous'); setReportCards([]); setMarksError(''); setScoreValues({});
    setExpandedReportId(''); setStudents([]); setSubjects([]); setSelectedSubject(''); setClassDetailsLoading(true); setTab('marks');
    try {
      const [studentResult, subjectResult] = await Promise.all([
        api<{ students: Student[] }>(`/teacher/classes/${item.id}/students`),
        api<{ subjects: Subject[] }>(`/teacher/classes/${item.id}/subjects`),
      ]);
      setStudents(studentResult.students); setSubjects(subjectResult.subjects); setSelectedSubject(subjectResult.subjects[0]?.id || '');
    } catch (error) { setMarksError(error instanceof Error ? error.message : 'Unable to open class.'); }
    finally { setClassDetailsLoading(false); }
  }

  function setScore(studentId: string, value: string) {
    if (value !== '' && !/^\d*(\.\d*)?$/.test(value)) return;
    setScoreValues((current) => ({ ...current, [studentId]: value }));
  }

  async function currentTermId() {
    const current = await api<{ term: { id: string } | null }>('/teacher/current-term');
    if (!current.term) throw new Error('There is no open academic term. Contact the school administrator.');
    return current.term.id;
  }

  async function saveContinuousAssessment() {
    if (!selectedClass || !selectedSubject) { setMarksError('Select a class and subject first.'); return; }
    if (!assessmentTitle.trim()) { setMarksError('Enter a name for this assessment.'); return; }
    const max = Number(maximumScore); const weight = Number(weightPoints);
    if (!Number.isFinite(max) || max <= 0) { setMarksError('Maximum score must be greater than zero.'); return; }
    if (!Number.isFinite(weight) || weight <= 0 || weight > 50) { setMarksError('Contribution must be between 0 and 50 points.'); return; }
    const submitted = students.filter((student) => scoreValues[student.id]?.trim() !== undefined && scoreValues[student.id]?.trim() !== '');
    if (!submitted.length) { setMarksError('Enter at least one learner mark.'); return; }
    if (submitted.some((student) => Number(scoreValues[student.id]) > max)) { setMarksError(`A score cannot exceed ${max}.`); return; }
    setSavingScores(true); setMarksError('');
    try {
      const termId = await currentTermId();
      const result = await api<{ assessmentId: string; saved: number }>('/assessments/with-scores', { method: 'POST', body: JSON.stringify({
        classId: selectedClass.id, subjectId: selectedSubject, termId, title: assessmentTitle.trim(), category,
        maximumScore: max, weightPoints: weight,
        scores: submitted.map((student) => ({ studentId: student.id, score: Number(scoreValues[student.id]) })),
      }) });
      Alert.alert('Marks saved', `${result.saved} learner marks were saved for ${selectedSubjectName}.`);
      setAssessmentTitle(''); setScoreValues({});
    } catch (error) { setMarksError(error instanceof Error ? error.message : 'Unable to save assessment marks.'); }
    finally { setSavingScores(false); }
  }

  async function loadExistingExamScores() {
    if (!selectedClass || !selectedSubject) return;
    setMarksError('');
    try {
      const termId = await currentTermId();
      const result = await api<{ scores: Array<{ student_id: string; score_out_of_50: string | number }> }>(
        `/exam-scores?classId=${selectedClass.id}&subjectId=${selectedSubject}&termId=${termId}`,
      );
      const next: Record<string, string> = {};
      result.scores.forEach((item) => { next[item.student_id] = String(item.score_out_of_50); });
      setScoreValues(next);
    } catch (error) { setMarksError(error instanceof Error ? error.message : 'Unable to load saved examination marks.'); }
  }

  function chooseEntryMode(mode: EntryMode) {
    setEntryMode(mode); setMarksError(''); setScoreValues({});
    if (mode === 'exam') void loadExistingExamScores();
    if (mode === 'report') void loadReportCards();
  }

  async function saveExamScores() {
    if (!selectedClass || !selectedSubject) { setMarksError('Select a class and subject first.'); return; }
    const submitted = students.filter((student) => scoreValues[student.id]?.trim() !== undefined && scoreValues[student.id]?.trim() !== '');
    if (!submitted.length) { setMarksError('Enter at least one examination mark.'); return; }
    if (submitted.some((student) => Number(scoreValues[student.id]) < 0 || Number(scoreValues[student.id]) > 50)) { setMarksError('Examination marks must be between 0 and 50.'); return; }
    setSavingScores(true); setMarksError('');
    try {
      const termId = await currentTermId();
      const result = await api<{ saved: number }>('/exam-scores/bulk', { method: 'POST', body: JSON.stringify({
        classId: selectedClass.id, subjectId: selectedSubject, termId,
        scores: submitted.map((student) => ({ studentId: student.id, score: Number(scoreValues[student.id]) })),
      }) });
      Alert.alert('Examination marks saved', `${result.saved} examination marks were saved out of 50 for ${selectedSubjectName}.`);
      setScoreValues({});
    } catch (error) { setMarksError(error instanceof Error ? error.message : 'Unable to save examination marks.'); }
    finally { setSavingScores(false); }
  }

  async function loadReportCards() {
    if (!selectedClass) return;
    setReportsLoading(true); setMarksError('');
    try {
      const termId = await currentTermId();
      const result = await api<{ reportCards: ReportCard[] }>(`/reports/cards?termId=${termId}&classId=${selectedClass.id}`);
      setReportCards(result.reportCards);
      const drafts: Record<string, ReportDraft> = {};
      result.reportCards.forEach((card) => {
        drafts[card.id] = {
          attendancePresent: card.attendance_present == null ? '' : String(card.attendance_present),
          attendanceTotal: card.attendance_total == null ? '' : String(card.attendance_total),
          conduct: card.conduct || '', attitude: card.attitude || '', interest: card.interest || '',
          classTeacherRemarks: card.class_teacher_remarks || '',
        };
      });
      setReportDrafts(drafts); setEntryMode('report');
    } catch (error) { setMarksError(error instanceof Error ? error.message : 'Unable to load report cards.'); }
    finally { setReportsLoading(false); }
  }

  function updateReportDraft(cardId: string, key: keyof ReportDraft, value: string) {
    setReportDrafts((current) => ({ ...current, [cardId]: { ...(current[cardId] || emptyDraft()), [key]: value } }));
  }

  async function saveReportCard(card: ReportCard): Promise<boolean> {
    const draft = reportDrafts[card.id]; if (!draft) return false;
    try {
      await api(`/reports/cards/${card.id}`, { method: 'PATCH', body: JSON.stringify({
        attendancePresent: draft.attendancePresent === '' ? undefined : Number(draft.attendancePresent),
        attendanceTotal: draft.attendanceTotal === '' ? undefined : Number(draft.attendanceTotal),
        conduct: draft.conduct, attitude: draft.attitude, interest: draft.interest,
        classTeacherRemarks: draft.classTeacherRemarks,
      }) });
      Alert.alert('Report details saved', `${card.first_name} ${card.last_name}'s report details have been saved.`);
      return true;
    } catch (error) { Alert.alert('Unable to save', error instanceof Error ? error.message : 'Please try again.'); return false; }
  }

  async function submitReportCard(card: ReportCard) {
    try {
      const saved = await saveReportCard(card);
      if (!saved) return;
      await api(`/reports/cards/${card.id}/submit`, { method: 'POST', body: '{}' });
      Alert.alert('Submitted for review', `${card.first_name} ${card.last_name}'s report card has been sent for approval.`);
      setReportCards((current) => current.map((item) => item.id === card.id ? { ...item, status: 'teacher_submitted' } : item));
    } catch (error) { Alert.alert('Cannot submit report card', error instanceof Error ? error.message : 'Please review the report card.'); }
  }

  async function refreshCurrentScreen() {
    setRefreshing(true);
    try {
      if (tab === 'home' || tab === 'classes') {
        await loadClasses();
      } else if (tab === 'marks' && selectedClass) {
        const [studentResult, subjectResult] = await Promise.all([
          api<{ students: Student[] }>(`/teacher/classes/${selectedClass.id}/students`),
          api<{ subjects: Subject[] }>(`/teacher/classes/${selectedClass.id}/subjects`),
        ]);
        setStudents(studentResult.students); setSubjects(subjectResult.subjects);
        if (entryMode === 'report') await loadReportCards();
        else if (entryMode === 'exam') await loadExistingExamScores();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to refresh this screen.';
      if (tab === 'marks') setMarksError(message); else setGlobalError(message);
    } finally { setRefreshing(false); }
  }

  function goToTab(nextTab: Tab) {
    setTab(nextTab); setDrawerOpen(false);
    if (nextTab === 'marks' && selectedClass && entryMode === 'report') void loadReportCards();
  }

  if (!bootstrapReady || !splashFinished) {
    return <LaunchSplash onFinish={onSplashFinish} waiting={!bootstrapReady} />;
  }

  if (!signedIn) return <SafeAreaView style={[styles.loginScreen, androidStatusBarInsetStyle]}>
    <StatusBar barStyle="dark-content" />
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.loginScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.loginHero}>
          <View style={styles.loginOrbOne} /><View style={styles.loginOrbTwo} /><View style={styles.loginOrbThree} />
          <Brand />
          <View style={styles.loginWelcome}>
            <View style={styles.loginLogoStage}><Image source={require('./assets/green-leaf-school-logo.png')} style={styles.loginLogo} resizeMode="contain" /></View>
            <Text style={styles.loginEyebrow}>TEACHER PORTAL</Text>
            <Text style={styles.loginTitle}>Your classroom,{ '\n' }your impact.</Text>
            <Text style={styles.loginSubtitle}>A thoughtful space to support every learner, record progress and prepare term reports.</Text>
          </View>
        </View>
        <Entrance style={styles.loginCard}>
          <Text style={styles.cardEyebrow}>WELCOME BACK</Text>
          <Text style={styles.loginCardTitle}>Sign in to continue.</Text>
          <Field label="Email address" value={email} onChangeText={setEmail} placeholder="Your school email" keyboardType="email-address" autoCapitalize="none" />
          <Field label="Password" value={password} onChangeText={setPassword} placeholder="Enter your password" secureTextEntry autoCapitalize="none" />
          {loginError !== '' && <Notice message={loginError} />}
          <AppButton label="Sign in to your workspace" onPress={() => void signIn()} disabled={signingIn || !email.trim() || !password} loading={signingIn} />
          <Text style={styles.loginHint}>Your teacher account is provided by the school administrator.</Text>
        </Entrance>
        <Text style={styles.loginFooter}>GREEN LEAF SCHOOL  ·  ATIMATIM — EDWENASE</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;

  const heading = tab === 'home' ? 'Today at school' : tab === 'classes' ? 'My classes' : tab === 'marks' ? 'Marks and reports' : 'My profile';
  const intro = tab === 'home' ? 'A little progress every day makes a difference.' : tab === 'classes' ? 'The learning groups currently assigned to you.' : tab === 'marks' ? 'Record learner progress and prepare term reports.' : 'Your school account and sign-in details.';
  const firstName = user?.fullName?.trim().split(/\s+/)[0] || 'Teacher';
  const modeButton = (mode: EntryMode, label: string) => <Pressable key={mode} onPress={() => chooseEntryMode(mode)} style={[styles.modeButton, entryMode === mode && styles.modeButtonActive]}>
    <Text style={[styles.modeButtonText, entryMode === mode && styles.modeButtonTextActive]}>{label}</Text>
  </Pressable>;

  return <SafeAreaView style={[styles.appScreen, androidStatusBarInsetStyle]}>
    <StatusBar barStyle="dark-content" />
    <View style={styles.topHeader}>
      <Pressable onPress={() => setDrawerOpen(true)} style={({ pressed }) => [styles.menuButton, pressed && styles.cardPressed]} accessibilityRole="button" accessibilityLabel="Open navigation menu">
        <View style={styles.menuLines}><View style={styles.menuLine} /><View style={[styles.menuLine, styles.menuLineShort]} /><View style={styles.menuLine} /></View>
      </Pressable>
      <Brand small />
      <BrandAvatar name={user?.fullName} onPress={() => goToTab('profile')} />
    </View>

    <ScrollView
      style={styles.mainScroll}
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshCurrentScreen()} tintColor={C.leaf} colors={[C.leaf, C.gold]} progressBackgroundColor={C.paper} />}
    >
      <Animated.View style={{ opacity: pageOpacity, transform: [{ translateY: pageOffset }] }}>
        <View style={styles.screenHeading}>
          <Text style={styles.screenEyebrow}>GREEN LEAF  ·  TEACHER SPACE</Text>
          <Text style={styles.screenTitle}>{tab === 'home' ? `Hello, ${firstName}.` : heading}</Text>
          <Text style={styles.screenIntro}>{intro}</Text>
        </View>

        {tab === 'home' && <>
          <Entrance>
            <View style={styles.heroCard}>
              <View style={styles.heroBlobOne} /><View style={styles.heroBlobTwo} />
              <View style={styles.heroTextWrap}>
                <Text style={styles.heroEyebrow}>YOUR TEACHER WORKSPACE</Text>
                <Text style={styles.heroTitle}>Every learner{ '\n' }counts.</Text>
                <Text style={styles.heroCopy}>Your daily work helps every child take another step forward.</Text>
                <Pressable onPress={() => goToTab('classes')} style={styles.heroAction}><Text style={styles.heroActionText}>Explore your classes  ›</Text></Pressable>
              </View>
              <View style={styles.heroLogoWrap}><Image source={require('./assets/green-leaf-school-logo.png')} style={styles.heroLogo} resizeMode="contain" /></View>
            </View>
          </Entrance>
          <View style={styles.metricGrid}>
            <Entrance delay={75} style={{ flex: 1 }}><View style={[styles.metricCard, { backgroundColor: C.pink }]}><Text style={styles.metricCaption}>TEACHING GROUPS</Text><Text style={styles.metricValue}>{classesLoading ? '—' : classes.length}</Text><Text style={styles.metricLabel}>Assigned classes</Text></View></Entrance>
            <Entrance delay={140} style={{ flex: 1 }}><View style={[styles.metricCard, { backgroundColor: C.butter }]}><Text style={styles.metricCaption}>LEARNERS</Text><Text style={styles.metricValue}>{classesLoading ? '—' : classes.reduce((sum, item) => sum + Number(item.student_count || 0), 0)}</Text><Text style={styles.metricLabel}>Across your classes</Text></View></Entrance>
          </View>
          <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Your classes</Text><Pressable onPress={() => goToTab('classes')} hitSlop={8}><Text style={styles.seeAll}>See all  ›</Text></Pressable></View>
          {classesLoading ? <View style={{ gap: 10 }}><SkeletonCard /><SkeletonCard /><SkeletonCard /></View> : classes.slice(0, 3).map((item, index) => <ClassCard key={item.id} item={item} index={index} onPress={() => void openClass(item)} />)}
          {!classesLoading && classes.length === 0 && <EmptyState title="Your classes will appear here" body="Once the school administrator assigns your classes and subjects, they will be available in this space." />}
          {globalError !== '' && <Notice message={globalError} retry={() => void loadClasses()} />}
          <AppButton label="Open all classes" onPress={() => goToTab('classes')} secondary />
        </>}

        {tab === 'classes' && <>
          <Entrance style={styles.classesSummary}>
            <View><Text style={styles.summaryEyebrow}>ACADEMIC YEAR</Text><Text style={styles.summaryTitle}>{classes.length} assigned class{classes.length === 1 ? '' : 'es'}</Text></View>
            <View style={styles.summaryCount}><Text style={styles.summaryCountText}>{classes.reduce((sum, item) => sum + Number(item.student_count || 0), 0)}</Text><Text style={styles.summaryCountLabel}>learners</Text></View>
          </Entrance>
          <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Your learning groups</Text></View>
          {classesLoading ? <View style={{ gap: 10 }}><SkeletonCard /><SkeletonCard /><SkeletonCard /></View> : classes.map((item, index) => <ClassCard key={item.id} item={item} index={index} onPress={() => void openClass(item)} />)}
          {!classesLoading && classes.length === 0 && <EmptyState title="No classes assigned" body="Ask the school administrator to assign your classes and subjects. They will appear here automatically." />}
          {globalError !== '' && <Notice message={globalError} retry={() => void loadClasses()} />}
        </>}

        {tab === 'marks' && <>
          {!selectedClass ? <>
            <View style={styles.noticeCard}><Text style={styles.noticeTitle}>Choose a class first</Text><Text style={styles.noticeCopy}>Select one of your assigned classes to load its learner list and teaching subjects.</Text></View>
            {classes.map((item, index) => <ClassCard key={item.id} item={item} index={index} onPress={() => void openClass(item)} />)}
            {classes.length === 0 && !classesLoading && <EmptyState title="No class assignments" body="Your administrator must assign a class and subject before you can enter marks." />}
          </> : <>
            <Entrance>
              <View style={styles.selectedClassCard}>
                <View style={styles.selectedClassInitial}><Text style={styles.selectedClassInitialText}>{selectedClass.level_code === 'CRECHE' ? 'C' : selectedClass.level_code === 'NURSERY' ? 'N' : selectedClass.level_code === 'PRIMARY' ? 'P' : 'J'}</Text></View>
                <View style={{ flex: 1 }}><Text style={styles.selectedClassEyebrow}>CURRENT CLASS</Text><Text style={styles.selectedClassName}>{selectedClass.name}{selectedClass.stream ? ` · ${selectedClass.stream}` : ''}</Text><Text style={styles.selectedClassMeta}>{selectedClass.level}  ·  {students.length} learners</Text></View>
                <Pressable onPress={() => { setSelectedClass(null); setEntryMode('continuous'); }} style={styles.changeClassButton}><Text style={styles.changeClass}>Change</Text></Pressable>
              </View>
            </Entrance>
            <View style={styles.modeSwitch}>{modeButton('continuous', 'Class score')}{modeButton('exam', 'Exam score')}{modeButton('report', 'Report details')}</View>
            {classDetailsLoading ? <View style={{ marginTop: 16, gap: 10 }}><SkeletonBlock height={52} radius={18} /><SkeletonCard /><SkeletonCard /></View> : <>
              {entryMode !== 'report' && <>
                <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Select subject</Text></View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroller}>
                  {subjects.map((subject) => <Pressable key={subject.id} onPress={() => { setSelectedSubject(subject.id); setScoreValues({}); }} style={[styles.subjectChip, selectedSubject === subject.id && styles.subjectChipActive]}><Text style={[styles.subjectChipText, selectedSubject === subject.id && styles.subjectChipTextActive]}>{subject.name}</Text></Pressable>)}
                </ScrollView>
                {subjects.length === 0 && <EmptyState title="No subjects assigned" body="Ask the administrator to set up the subject list and assign your teaching responsibilities." />}
                {subjects.length > 0 && <Entrance style={styles.assessmentPanel}>
                  {entryMode === 'continuous' ? <>
                    <Text style={styles.formHeading}>Continuous assessment</Text>
                    <Text style={styles.formSubheading}>Create an activity and enter the marks for each learner.</Text>
                    <Field label="Assessment title" value={assessmentTitle} onChangeText={setAssessmentTitle} placeholder="e.g. Week 4 class exercise" />
                    <Text style={styles.fieldLabel}>Assessment type</Text>
                    <View style={styles.categoryGrid}>{categories.map((option) => <Pressable key={option.key} onPress={() => setCategory(option.key)} style={[styles.categoryChip, category === option.key && styles.categoryChipActive]}><Text style={[styles.categoryText, category === option.key && styles.categoryTextActive]}>{option.label}</Text></Pressable>)}</View>
                    <View style={styles.twoFields}>
                      <View style={{ flex: 1 }}><Field label="Maximum raw mark" value={maximumScore} onChangeText={setMaximumScore} keyboardType="decimal-pad" placeholder="20" /></View>
                      <View style={{ flex: 1 }}><Field label="Contribution / 50" value={weightPoints} onChangeText={setWeightPoints} keyboardType="decimal-pad" placeholder="10" /></View>
                    </View>
                    <Text style={styles.helperCopy}>The contribution is the number of points this assessment adds to the 50-point class score. The system scales each learner's raw mark automatically.</Text>
                  </> : <>
                    <Text style={styles.formHeading}>Term examination marks</Text>
                    <Text style={styles.formSubheading}>Enter each learner's examination score directly out of 50.</Text>
                  </>}
                  <View style={styles.markEntryHeader}><View><Text style={styles.formHeading}>Learner marks</Text><Text style={styles.markHint}>Blank rows are skipped.</Text></View><Text style={styles.outOfLabel}>OUT OF {entryMode === 'exam' ? '50' : maximumScore || '—'}</Text></View>
                  {students.map((student, index) => <View style={styles.studentMarkRow} key={student.id}>
                    <View style={styles.studentMarkIdentity}><Text style={styles.studentNumber}>{String(index + 1).padStart(2, '0')}</Text><View style={{ flex: 1 }}><Text style={styles.studentName}>{student.first_name} {student.middle_name ? `${student.middle_name} ` : ''}{student.last_name}</Text><Text style={styles.studentAdmission}>{student.roll_number || student.admission_number}</Text></View></View>
                    <TextInput value={scoreValues[student.id] ?? ''} onChangeText={(value) => setScore(student.id, value)} placeholder="—" keyboardType="decimal-pad" placeholderTextColor="#AAB4AA" style={styles.scoreInput} />
                  </View>)}
                  {students.length === 0 && <Text style={styles.emptyInline}>No active students are enrolled in this class.</Text>}
                  {marksError !== '' && <Notice message={marksError} />}
                  <AppButton label={savingScores ? 'Saving marks…' : entryMode === 'exam' ? 'Save examination marks' : 'Save assessment marks'} onPress={() => void (entryMode === 'exam' ? saveExamScores() : saveContinuousAssessment())} disabled={savingScores || students.length === 0} loading={savingScores} />
                </Entrance>}
              </>}

              {entryMode === 'report' && <View style={{ marginTop: 14 }}>
                {reportsLoading ? <View style={{ gap: 10 }}><SkeletonCard /><SkeletonCard /></View> : reportCards.length === 0 ? <EmptyState title="No report cards ready yet" body="Ask the administrator to generate report cards for this class and term. You can then enter attendance, conduct, attitude, interest and class-teacher remarks here." /> : reportCards.map((card, index) => {
                  const draft = reportDrafts[card.id] || emptyDraft(); const expanded = expandedReportId === card.id;
                  return <Entrance key={card.id} delay={index * 55}>
                    <View style={styles.reportEditorCard}>
                      <Pressable onPress={() => setExpandedReportId(expanded ? '' : card.id)} style={styles.reportEditorHead}>
                        <View style={styles.reportAvatar}><Text style={styles.reportAvatarText}>{initials(`${card.first_name} ${card.last_name}`)}</Text></View>
                        <View style={{ flex: 1 }}><Text style={styles.studentName}>{card.first_name} {card.middle_name ? `${card.middle_name} ` : ''}{card.last_name}</Text><Text style={styles.studentAdmission}>{card.admission_number}</Text></View>
                        <View style={[styles.statusPill, card.status === 'teacher_submitted' && styles.statusPillSubmitted]}><Text style={[styles.reportStatus, card.status === 'teacher_submitted' && styles.reportStatusSubmitted]}>{card.status.replaceAll('_', ' ')}</Text></View>
                        <Text style={styles.reportExpand}>{expanded ? '−' : ' + '}</Text>
                      </Pressable>
                      {expanded && <View style={styles.reportEditorBody}>
                        <View style={styles.twoFields}>
                          <View style={{ flex: 1 }}><Field label="Attendance present" value={draft.attendancePresent} onChangeText={(value) => updateReportDraft(card.id, 'attendancePresent', value)} keyboardType="number-pad" placeholder="e.g. 58" /></View>
                          <View style={{ flex: 1 }}><Field label="Attendance out of" value={draft.attendanceTotal} onChangeText={(value) => updateReportDraft(card.id, 'attendanceTotal', value)} keyboardType="number-pad" placeholder="e.g. 60" /></View>
                        </View>
                        <Field label="Conduct" value={draft.conduct} onChangeText={(value) => updateReportDraft(card.id, 'conduct', value)} placeholder="Learner's conduct" />
                        <Field label="Attitude" value={draft.attitude} onChangeText={(value) => updateReportDraft(card.id, 'attitude', value)} placeholder="Attitude to learning" />
                        <Field label="Interest" value={draft.interest} onChangeText={(value) => updateReportDraft(card.id, 'interest', value)} placeholder="Learner's interests" />
                        <Field label="Class teacher's remarks" value={draft.classTeacherRemarks} onChangeText={(value) => updateReportDraft(card.id, 'classTeacherRemarks', value)} placeholder="Write a term comment for this learner" />
                        <Text style={styles.reportHint}>Save and submit this report for headteacher review. Promotion is handled by the administration workflow.</Text>
                        {card.grading_review_required && <Notice message={card.grading_review_note || 'A grading scale needs review before submission.'} />}
                        {card.status === 'teacher_submitted' && <Notice message="This report has already been submitted and is awaiting headteacher review." />}
                        <AppButton label="Save report details" onPress={() => void saveReportCard(card)} secondary />
                        <AppButton label={card.status === 'teacher_submitted' ? 'Already submitted' : 'Submit report card for review'} onPress={() => void submitReportCard(card)} disabled={card.status === 'teacher_submitted' || card.grading_review_required} />
                      </View>}
                    </View>
                  </Entrance>;
                })}
                {marksError !== '' && <Notice message={marksError} />}
              </View>}
            </>}
          </>}
        </>}

        {tab === 'profile' && <>
          <Entrance style={styles.profileCard}>
            <View style={styles.profileDecor} />
            <View style={styles.profileAvatar}><Text style={styles.profileInitials}>{initials(user?.fullName)}</Text></View>
            <Text style={styles.profileName}>{user?.fullName || 'Teacher account'}</Text>
            <Text style={styles.profileRole}>TEACHER</Text>
            <View style={styles.profileDivider} />
            <View style={styles.profileInfo}><Text style={styles.profileLabel}>EMAIL ADDRESS</Text><Text style={styles.profileValue}>{user?.email || '—'}</Text></View>
            <View style={styles.profileInfo}><Text style={styles.profileLabel}>SCHOOL</Text><Text style={styles.profileValue}>Green Leaf School · Atimatim — Edwenase</Text></View>
          </Entrance>
          <Entrance delay={90} style={styles.noticeCard}><Text style={styles.noticeTitle}>Password assistance</Text><Text style={styles.noticeCopy}>Contact the school administrator to reset your password securely.</Text></Entrance>
          <AppButton label="Sign out" onPress={() => void signOut()} secondary />
        </>}
      </Animated.View>
    </ScrollView>

    <View style={styles.bottomDock}>
      <View style={styles.tabBar}>{tabs.map((item) => {
        const active = tab === item.key;
        return <Pressable key={item.key} onPress={() => goToTab(item.key)} style={[styles.tabItem, active && styles.tabItemActive]} accessibilityRole="button" accessibilityState={{ selected: active }}>
          <Text style={[styles.tabGlyph, active && styles.tabGlyphActive]}>{item.glyph}</Text>
          {active && <Text style={styles.tabLabelActive}>{item.label}</Text>}
        </Pressable>;
      })}</View>
    </View>

    <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)} statusBarTranslucent={Platform.OS === 'android'}>
      <View style={styles.drawerRoot}>
        <Pressable style={styles.drawerBackdrop} onPress={() => setDrawerOpen(false)} />
        <View style={styles.drawerPanel}>
          <View style={styles.drawerBrand}><Brand /></View>
          <Text style={styles.drawerSection}>YOUR WORKSPACE</Text>
          {tabs.map((item) => <Pressable key={item.key} onPress={() => goToTab(item.key)} style={[styles.drawerItem, tab === item.key && styles.drawerItemActive]}>
            <Text style={[styles.drawerGlyph, tab === item.key && styles.drawerGlyphActive]}>{item.glyph}</Text>
            <Text style={[styles.drawerLabel, tab === item.key && styles.drawerLabelActive]}>{item.label}</Text>
          </Pressable>)}
          <View style={styles.drawerFooter}><Text style={styles.drawerTeacherName}>{user?.fullName}</Text><Text style={styles.drawerSchool}>Green Leaf School</Text><Pressable onPress={() => void signOut()} style={styles.drawerSignOut}><Text style={styles.drawerSignOutText}>Sign out</Text></Pressable></View>
        </View>
      </View>
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  splashScreen: { flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  splashContent: { alignItems: 'center', justifyContent: 'center', width: '100%', height: 340 },
  splashHalo: { position: 'absolute', width: 258, height: 258, borderRadius: 130, backgroundColor: '#F0F5ED', borderWidth: 1, borderColor: '#E9EFE5' },
  splashLogo: { width: 205, height: 205, zIndex: 2 }, splashName: { color: C.ink, fontSize: 17, fontWeight: '900', letterSpacing: 2.1, marginTop: 15 },
  splashWorkspace: { color: C.leaf, fontSize: 9, fontWeight: '800', letterSpacing: 2.2, marginTop: 6 },
  splashFooter: { position: 'absolute', bottom: 42, alignItems: 'center', gap: 9 }, splashMotto: { color: C.muted, fontSize: 11, letterSpacing: 0.5 }, splashDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.gold },
  splashDecorOne: { position: 'absolute', width: 290, height: 290, borderRadius: 145, backgroundColor: '#E7F3EC', top: -150, left: -105 },
  splashDecorTwo: { position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: '#F9E8EF', bottom: -115, right: -75 },
  splashDecorThree: { position: 'absolute', width: 145, height: 145, borderRadius: 75, borderWidth: 22, borderColor: '#F2EDDA', top: '22%', right: -95 },

  loginScreen: { flex: 1, backgroundColor: C.canvas }, loginScroll: { flexGrow: 1, paddingHorizontal: 21, paddingTop: 10, paddingBottom: 24 },
  loginHero: { minHeight: 440, justifyContent: 'space-between', overflow: 'hidden', paddingTop: 14, paddingHorizontal: 5 },
  loginOrbOne: { position: 'absolute', width: 280, height: 280, borderRadius: 160, backgroundColor: C.mint, top: 95, right: -115 },
  loginOrbTwo: { position: 'absolute', width: 220, height: 220, borderRadius: 130, backgroundColor: C.pink, top: 150, left: -135 },
  loginOrbThree: { position: 'absolute', width: 190, height: 190, borderRadius: 100, borderWidth: 22, borderColor: '#F0EAD4', top: 245, right: -80 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 }, brandLogo: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#FFFFFF' }, brandLogoSmall: { width: 34, height: 34, borderRadius: 17 },
  brandName: { fontSize: 12, fontWeight: '900', letterSpacing: 0.7, color: C.ink }, brandNameSmall: { fontSize: 10 }, brandNameLight: { color: '#FFFFFF' },
  brandSub: { fontSize: 7, letterSpacing: 1.45, color: C.leaf, fontWeight: '800', marginTop: 3 }, brandSubLight: { color: '#D8E8DC' },
  loginWelcome: { alignItems: 'flex-start', paddingTop: 14, paddingBottom: 26 },
  loginLogoStage: { width: 145, height: 145, borderRadius: 76, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.76)', marginBottom: 20, shadowColor: '#435B48', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 18, elevation: 3 },
  loginLogo: { width: 134, height: 134 }, loginEyebrow: { color: C.leaf, fontSize: 9, fontWeight: '900', letterSpacing: 2.1, marginBottom: 9 },
  loginTitle: { fontSize: 35, lineHeight: 39, color: C.ink, fontWeight: '800', letterSpacing: -1.2 },
  loginSubtitle: { color: C.muted, fontSize: 12, lineHeight: 19, marginTop: 10, maxWidth: 330 },
  loginCard: { backgroundColor: C.paper, borderRadius: 27, borderWidth: 1, borderColor: '#ECEDE9', padding: 21, gap: 12, shadowColor: '#37453D', shadowOffset: { width: 0, height: 9 }, shadowOpacity: 0.06, shadowRadius: 19, elevation: 3 },
  cardEyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.8, color: C.leaf }, loginCardTitle: { fontSize: 22, fontWeight: '800', color: C.ink, marginTop: -5, marginBottom: 2 },
  field: { gap: 7, marginBottom: 3 }, fieldLabel: { fontSize: 10, color: '#43554A', fontWeight: '800' },
  input: { height: 52, borderWidth: 1, borderColor: C.line, borderRadius: 15, paddingHorizontal: 15, color: C.ink, fontSize: 13, backgroundColor: '#FCFCFB' },
  button: { minHeight: 53, borderRadius: 17, backgroundColor: C.deep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, marginTop: 7 },
  buttonText: { color: C.white, fontSize: 13, fontWeight: '800' }, buttonSecondary: { backgroundColor: C.paper, borderWidth: 1, borderColor: '#DDE4DD' }, buttonSecondaryText: { color: C.forest },
  buttonDisabled: { opacity: 0.55 }, buttonPressed: { transform: [{ scale: 0.985 }], opacity: 0.92 }, loginHint: { fontSize: 9, color: '#869087', textAlign: 'center', lineHeight: 15, marginTop: 1 },
  loginFooter: { fontSize: 8, color: '#8B958D', letterSpacing: 1.2, textAlign: 'center', marginTop: 18 },

  appScreen: { flex: 1, backgroundColor: C.paper }, topHeader: { minHeight: 70, paddingHorizontal: 17, paddingVertical: 9, backgroundColor: C.paper, borderBottomWidth: 1, borderBottomColor: C.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  menuButton: { width: 44, height: 44, borderRadius: 23, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper },
  menuLines: { width: 18, gap: 4 }, menuLine: { height: 1.8, borderRadius: 2, width: 18, backgroundColor: C.ink }, menuLineShort: { width: 12 },
  headerAvatar: { width: 42, height: 42, borderRadius: 22, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  headerAvatarText: { fontSize: 11, fontWeight: '900', color: C.forest }, mainScroll: { flex: 1, backgroundColor: C.canvas }, screenContent: { paddingHorizontal: 19, paddingTop: 19, paddingBottom: 25 },
  screenHeading: { marginBottom: 19 }, screenEyebrow: { fontSize: 8, letterSpacing: 1.7, fontWeight: '900', color: C.leaf, marginBottom: 7 },
  screenTitle: { fontSize: 29, fontWeight: '800', color: C.ink, letterSpacing: -0.9 }, screenIntro: { fontSize: 11, lineHeight: 17, color: C.muted, marginTop: 6 },
  heroCard: { minHeight: 206, borderRadius: 28, padding: 20, backgroundColor: C.mint, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  heroBlobOne: { position: 'absolute', right: -38, top: -65, width: 220, height: 220, borderRadius: 120, backgroundColor: '#E8E5B8', opacity: 0.84 },
  heroBlobTwo: { position: 'absolute', right: 25, bottom: -100, width: 200, height: 200, borderRadius: 105, backgroundColor: '#B7DCCB', opacity: 0.9 },
  heroTextWrap: { flex: 1, zIndex: 2 }, heroEyebrow: { fontSize: 8, letterSpacing: 1.5, color: '#4F7767', fontWeight: '900' },
  heroTitle: { fontSize: 27, lineHeight: 29, fontWeight: '900', color: C.ink, marginTop: 8, letterSpacing: -0.7 },
  heroCopy: { fontSize: 10, lineHeight: 15, color: '#4D655A', marginTop: 8, maxWidth: 205 },
  heroAction: { alignSelf: 'flex-start', backgroundColor: C.ink, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9, marginTop: 13 },
  heroActionText: { color: C.white, fontSize: 9, fontWeight: '800' },
  heroLogoWrap: { width: 89, height: 89, borderRadius: 48, backgroundColor: 'rgba(255,255,255,0.76)', alignItems: 'center', justifyContent: 'center', marginLeft: 5, zIndex: 2 },
  heroLogo: { width: 82, height: 82 }, metricGrid: { flexDirection: 'row', gap: 11, marginTop: 13 },
  metricCard: { borderRadius: 22, padding: 16, minHeight: 113, justifyContent: 'space-between' },
  metricCaption: { fontSize: 7, letterSpacing: 1.2, fontWeight: '900', color: '#687069' }, metricValue: { fontSize: 28, fontWeight: '900', color: C.ink, marginTop: 6 }, metricLabel: { fontSize: 9, color: '#616A63', marginTop: 1 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 11 },
  sectionTitle: { fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }), fontSize: 18, color: C.ink, fontWeight: '700' }, seeAll: { color: C.leaf, fontSize: 10, fontWeight: '900' },
  classCard: { backgroundColor: C.paper, borderWidth: 1, borderColor: '#E9EBE7', borderRadius: 25, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10, shadowColor: '#536256', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.035, shadowRadius: 7, elevation: 1 },
  cardPressed: { transform: [{ scale: 0.985 }], opacity: 0.93 }, classCardIcon: { width: 52, height: 52, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  classCardIconText: { fontSize: 17, fontWeight: '900', color: C.forest }, classCardBody: { flex: 1 }, classCardName: { fontSize: 13, fontWeight: '800', color: C.ink },
  classCardMeta: { fontSize: 9, color: C.muted, marginTop: 4 }, classCardStudents: { fontSize: 9, color: C.leaf, fontWeight: '800', marginTop: 6 },
  cardArrow: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#F3F5F1', justifyContent: 'center', alignItems: 'center' }, cardArrowText: { fontSize: 19, lineHeight: 21, color: '#6E7D72' },
  skeletonCard: { height: 78, padding: 13, borderRadius: 24, borderWidth: 1, borderColor: C.line, backgroundColor: C.paper, flexDirection: 'row', alignItems: 'center', gap: 13 },
  classesSummary: { backgroundColor: C.pink, borderRadius: 25, padding: 19, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summaryEyebrow: { color: '#866A78', fontSize: 8, fontWeight: '900', letterSpacing: 1.4 }, summaryTitle: { color: C.ink, fontSize: 20, fontWeight: '900', marginTop: 7 },
  summaryCount: { minWidth: 65, height: 65, borderRadius: 34, backgroundColor: 'rgba(255,255,255,0.72)', justifyContent: 'center', alignItems: 'center' },
  summaryCountText: { color: C.ink, fontSize: 20, fontWeight: '900' }, summaryCountLabel: { color: C.muted, fontSize: 8, marginTop: 1 },

  noticeCard: { padding: 17, borderRadius: 22, backgroundColor: '#EEF4EF', borderWidth: 1, borderColor: '#E1EAE2', marginBottom: 14 },
  noticeTitle: { fontSize: 13, fontWeight: '900', color: C.forest }, noticeCopy: { fontSize: 10, lineHeight: 16, color: C.muted, marginTop: 5 },
  selectedClassCard: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: C.mint, borderRadius: 24, padding: 15 },
  selectedClassInitial: { width: 48, height: 48, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  selectedClassInitialText: { color: C.forest, fontSize: 18, fontWeight: '900' }, selectedClassEyebrow: { color: '#5D796C', fontSize: 7, fontWeight: '900', letterSpacing: 1.3 },
  selectedClassName: { color: C.ink, fontWeight: '900', fontSize: 13, marginTop: 4 }, selectedClassMeta: { color: '#5D766A', fontSize: 9, marginTop: 3 },
  changeClassButton: { backgroundColor: 'rgba(255,255,255,0.72)', borderRadius: 13, paddingHorizontal: 10, paddingVertical: 8 }, changeClass: { color: C.forest, fontSize: 9, fontWeight: '900' },
  modeSwitch: { flexDirection: 'row', backgroundColor: '#ECEFEC', borderRadius: 20, padding: 4, marginTop: 16, gap: 3 },
  modeButton: { flex: 1, paddingVertical: 11, paddingHorizontal: 3, alignItems: 'center', borderRadius: 17 },
  modeButtonActive: { backgroundColor: C.paper, shadowColor: '#34463B', shadowOpacity: 0.08, shadowRadius: 5, elevation: 2 },
  modeButtonText: { fontSize: 9, fontWeight: '800', color: C.muted }, modeButtonTextActive: { color: C.forest },
  chipScroller: { gap: 8, paddingBottom: 5 }, subjectChip: { paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: C.line, borderRadius: 19, backgroundColor: C.paper },
  subjectChipActive: { backgroundColor: C.deep, borderColor: C.deep }, subjectChipText: { fontSize: 10, color: '#647067', fontWeight: '800' }, subjectChipTextActive: { color: C.white },
  assessmentPanel: { backgroundColor: C.paper, borderWidth: 1, borderColor: '#E9EBE7', borderRadius: 25, padding: 17, marginTop: 14, shadowColor: '#536256', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.035, shadowRadius: 8, elevation: 1 },
  formHeading: { fontSize: 16, fontWeight: '900', color: C.ink, marginBottom: 4 }, formSubheading: { fontSize: 10, color: C.muted, lineHeight: 15, marginBottom: 15 },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8, marginBottom: 13 },
  categoryChip: { borderWidth: 1, borderColor: C.line, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#FAFBF9' },
  categoryChipActive: { borderColor: C.leaf, backgroundColor: '#E6F2E9' }, categoryText: { fontSize: 9, color: C.muted, fontWeight: '800' }, categoryTextActive: { color: C.forest },
  twoFields: { flexDirection: 'row', gap: 10 }, helperCopy: { fontSize: 9, color: C.muted, lineHeight: 15, marginBottom: 9 },
  markEntryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 8, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 15 },
  markHint: { fontSize: 9, color: C.muted, marginTop: 3 }, outOfLabel: { fontSize: 8, fontWeight: '900', color: C.leaf, backgroundColor: '#EDF5EF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 11 },
  studentMarkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 11, borderTopWidth: 1, borderTopColor: '#F0F1ED', gap: 12 },
  studentMarkIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 }, studentNumber: { fontSize: 9, fontWeight: '900', color: '#98A39A', width: 19 },
  studentName: { fontSize: 11, fontWeight: '800', color: C.ink }, studentAdmission: { fontSize: 8, color: C.muted, marginTop: 3 },
  scoreInput: { width: 68, height: 43, borderWidth: 1, borderColor: C.line, borderRadius: 14, textAlign: 'center', backgroundColor: '#FAFBF9', color: C.forest, fontSize: 13, fontWeight: '900' },
  emptyInline: { fontSize: 10, color: C.muted, paddingVertical: 20, textAlign: 'center' },
  errorNotice: { backgroundColor: '#F9ECEA', borderColor: '#EED8D4', borderWidth: 1, padding: 12, borderRadius: 15, marginTop: 10, marginBottom: 7 },
  errorText: { fontSize: 10, color: C.red, lineHeight: 16 }, retryText: { fontSize: 10, fontWeight: '900', color: C.leaf, marginTop: 7 },
  emptyState: { alignItems: 'center', padding: 25, backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, borderRadius: 24, marginVertical: 10 },
  emptyLogoWrap: { width: 58, height: 58, borderRadius: 30, backgroundColor: C.canvas, alignItems: 'center', justifyContent: 'center' }, emptyLogo: { width: 54, height: 54 },
  emptyTitle: { fontSize: 13, fontWeight: '900', color: C.forest, marginTop: 12 }, emptyBody: { fontSize: 10, lineHeight: 16, color: C.muted, textAlign: 'center', marginTop: 5 },
  reportEditorCard: { backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, borderRadius: 22, marginBottom: 10, overflow: 'hidden' },
  reportEditorHead: { padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10 }, reportAvatar: { width: 40, height: 40, borderRadius: 17, backgroundColor: C.butter, alignItems: 'center', justifyContent: 'center' },
  reportAvatarText: { color: C.forest, fontSize: 10, fontWeight: '900' }, reportExpand: { color: C.muted, fontSize: 18, fontWeight: '700', paddingHorizontal: 4 }, statusPill: { backgroundColor: '#F1F3F0', borderRadius: 14, paddingHorizontal: 9, paddingVertical: 6 },
  statusPillSubmitted: { backgroundColor: '#E6F2E9' }, reportStatus: { fontSize: 7, fontWeight: '900', color: C.muted, textTransform: 'capitalize' }, reportStatusSubmitted: { color: C.leaf },
  reportEditorBody: { padding: 14, borderTopWidth: 1, borderTopColor: C.line, gap: 9 }, reportHint: { fontSize: 9, lineHeight: 15, color: C.muted, marginTop: 1 },
  profileCard: { backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, borderRadius: 27, padding: 22, alignItems: 'center', overflow: 'hidden' },
  profileDecor: { position: 'absolute', width: 220, height: 220, borderRadius: 120, right: -115, top: -145, backgroundColor: C.mint },
  profileAvatar: { width: 78, height: 78, borderRadius: 40, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: '#FFFFFF' },
  profileInitials: { color: C.forest, fontSize: 20, fontWeight: '900' }, profileName: { fontSize: 18, color: C.ink, fontWeight: '900', marginTop: 12 },
  profileRole: { fontSize: 8, letterSpacing: 1.5, color: C.leaf, fontWeight: '900', marginTop: 4 }, profileDivider: { height: 1, backgroundColor: C.line, width: '100%', marginVertical: 18 },
  profileInfo: { width: '100%', marginBottom: 13 }, profileLabel: { fontSize: 8, color: C.muted, fontWeight: '900', letterSpacing: 1.1 }, profileValue: { fontSize: 11, color: C.ink, fontWeight: '700', marginTop: 5 },
  bottomDock: { paddingHorizontal: 17, paddingTop: 7, paddingBottom: 6, backgroundColor: C.canvas },
  tabBar: { minHeight: 65, borderRadius: 28, backgroundColor: C.paper, borderWidth: 1, borderColor: '#ECEEE9', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 7, paddingVertical: 6, shadowColor: '#4C5B50', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 4 },
  tabItem: { flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', gap: 1 }, tabItemActive: { flex: 1.35, backgroundColor: '#171A18', flexDirection: 'row', gap: 7, paddingHorizontal: 12 },
  tabGlyph: { fontSize: 20, color: '#7B857D', lineHeight: 24 }, tabGlyphActive: { color: C.white }, tabLabelActive: { fontSize: 10, fontWeight: '800', color: C.white },

  drawerRoot: { flex: 1, flexDirection: 'row' }, drawerBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(12,24,17,0.34)' },
  drawerPanel: { width: '78%', maxWidth: 310, height: '100%', backgroundColor: C.paper, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 0) + 18 : 38, paddingHorizontal: 18, paddingBottom: 28 },
  drawerBrand: { paddingBottom: 27, borderBottomWidth: 1, borderBottomColor: C.line }, drawerSection: { color: C.leaf, fontSize: 8, fontWeight: '900', letterSpacing: 1.5, marginTop: 25, marginBottom: 10 },
  drawerItem: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 13, paddingVertical: 13, borderRadius: 16, marginBottom: 5 },
  drawerItemActive: { backgroundColor: '#E9F2E9' }, drawerGlyph: { color: '#718078', fontSize: 18, width: 25, textAlign: 'center' },
  drawerGlyphActive: { color: C.leaf }, drawerLabel: { color: '#68736B', fontSize: 12, fontWeight: '700' }, drawerLabelActive: { color: C.forest, fontWeight: '900' },
  drawerFooter: { marginTop: 'auto', borderTopWidth: 1, borderTopColor: C.line, paddingTop: 18 }, drawerTeacherName: { color: C.ink, fontWeight: '900', fontSize: 12 },
  drawerSchool: { color: C.muted, fontSize: 9, marginTop: 4 }, drawerSignOut: { marginTop: 20, backgroundColor: '#F8EBE8', borderRadius: 15, padding: 13, alignItems: 'center' },
  drawerSignOutText: { color: C.red, fontSize: 11, fontWeight: '900' },
});
