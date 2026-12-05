import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/browser_client.dart';
import 'package:http/http.dart' as http;

const olive = Color(0xFF687247);
const oliveDark = Color(0xFF4F5A32);
const canvas = Color(0xFFF4F3EA);
const ink = Color(0xFF26301D);

void main() => runApp(const CampusPortal());

class CampusPortal extends StatelessWidget {
  const CampusPortal({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'Campus — your student portal',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          useMaterial3: true,
          scaffoldBackgroundColor: canvas,
          colorScheme: ColorScheme.fromSeed(seedColor: olive),
          fontFamily: 'PortalSans',
        ),
        home: const PortalPage(),
      );
}

class PortalApi {
  final http.Client _client = BrowserClient()..withCredentials = true;

  Future<Map<String, dynamic>> request(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
  }) async {
    final uri = Uri.base.resolve(path);
    final headers = <String, String>{};
    if (body != null) headers['Content-Type'] = 'application/json';
    late http.Response response;
    if (method == 'POST') {
      response = await _client.post(uri, headers: headers, body: jsonEncode(body));
    } else {
      response = await _client.get(uri, headers: headers);
    }
    final decoded = response.body.isEmpty
        ? <String, dynamic>{}
        : (jsonDecode(response.body) as Map).cast<String, dynamic>();
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(decoded['error'] ?? 'Could not connect. Check your connection and try again.');
    }
    return decoded;
  }
}

class PortalPage extends StatefulWidget {
  const PortalPage({super.key});

  @override
  State<PortalPage> createState() => _PortalPageState();
}

class _PortalPageState extends State<PortalPage> {
  final api = PortalApi();
  final formKey = GlobalKey<FormState>();
  final nameController = TextEditingController();
  final emailController = TextEditingController();
  final passwordController = TextEditingController();
  Map<String, dynamic>? student;
  Map<String, dynamic> dashboard = {};
  bool loading = true;
  bool busy = false;
  bool registering = false;
  bool passwordVisible = false;
  String? error;
  int selectedPage = 0;

  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    try {
      final result = await api.request('/api/auth/me');
      student = result['student'] as Map<String, dynamic>?;
      if (student != null) await _loadDashboard();
    } catch (_) {
      // Show the sign-in card; submitting the form will show any API error.
    }
    if (mounted) setState(() => loading = false);
  }

  Future<void> _loadDashboard() async {
    dashboard = await api.request('/api/dashboard');
  }

  Future<void> _submitAuth() async {
    if (!formKey.currentState!.validate()) return;
    setState(() { busy = true; error = null; });
    try {
      final result = await api.request(
        registering ? '/api/auth/register' : '/api/auth/login',
        method: 'POST',
        body: {
          if (registering) 'name': nameController.text.trim(),
          'email': emailController.text.trim(),
          'password': passwordController.text,
        },
      );
      student = result['student'] as Map<String, dynamic>?;
      await _loadDashboard();
      if (mounted) setState(() { selectedPage = 0; busy = false; });
    } catch (exception) {
      if (mounted) setState(() { error = exception.toString().replaceFirst('Exception: ', ''); busy = false; });
    }
  }

  Future<void> _signOut() async {
    try { await api.request('/api/auth/logout', method: 'POST', body: {}); } catch (_) {}
    if (!mounted) return;
    setState(() { student = null; dashboard = {}; selectedPage = 0; });
    nameController.clear();
    emailController.clear();
    passwordController.clear();
  }

  Future<void> _toggleAssignment(String id) async {
    try {
      await api.request('/api/assignments/$id/toggle', method: 'POST', body: {});
      await _loadDashboard();
      if (mounted) setState(() {});
    } catch (exception) {
      if (mounted) _showMessage(exception.toString().replaceFirst('Exception: ', ''));
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  void dispose() {
    nameController.dispose();
    emailController.dispose();
    passwordController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator(color: olive)));
    }
    return student == null ? _authPage() : _portalShell();
  }

  Widget _authPage() {
    final wide = MediaQuery.sizeOf(context).width >= 560;
    return Scaffold(
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(22),
          child: Container(
            width: 440,
            padding: EdgeInsets.symmetric(horizontal: wide ? 42 : 25, vertical: 36),
            decoration: BoxDecoration(
              color: olive,
              borderRadius: BorderRadius.circular(26),
              boxShadow: const [BoxShadow(color: Color(0x22364022), blurRadius: 38, offset: Offset(0, 18))],
            ),
            child: Form(
              key: formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Center(child: _Brand(light: true)),
                  const SizedBox(height: 32),
                  Text(registering ? 'Create your account' : 'Welcome back',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.white, fontSize: 27, fontWeight: FontWeight.w700, letterSpacing: -.5)),
                  const SizedBox(height: 8),
                  Text(registering ? 'Your student space starts here.' : 'Sign in to your student space.',
                    textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFFDDE2CB), fontSize: 14)),
                  const SizedBox(height: 25),
                  Container(
                    padding: const EdgeInsets.all(4),
                    decoration: BoxDecoration(color: const Color(0x33414A2B), borderRadius: BorderRadius.circular(12)),
                    child: Row(children: [
                      _authTab('Sign in', !registering, () => setState(() { registering = false; error = null; })),
                      _authTab('Create account', registering, () => setState(() { registering = true; error = null; })),
                    ]),
                  ),
                  const SizedBox(height: 23),
                  if (registering) ...[
                    _fieldLabel('Full name'),
                    _authInput(nameController, 'Your full name', icon: Icons.person_outline,
                      validator: (value) => (value == null || value.trim().length < 2) ? 'Enter your name.' : null),
                    const SizedBox(height: 15),
                  ],
                  _fieldLabel('Email address'),
                  _authInput(emailController, 'you@school.edu', icon: Icons.mail_outline, keyboard: TextInputType.emailAddress,
                    validator: (value) => (value == null || !value.contains('@')) ? 'Enter a valid email address.' : null),
                  const SizedBox(height: 15),
                  _fieldLabel('Password'),
                  _authInput(passwordController, registering ? 'At least 10 characters' : 'Your password', icon: Icons.lock_outline,
                    obscure: !passwordVisible,
                    suffix: IconButton(onPressed: () => setState(() => passwordVisible = !passwordVisible),
                      icon: Icon(passwordVisible ? Icons.visibility_off : Icons.visibility, color: oliveDark, size: 20)),
                    validator: (value) => (value == null || value.length < 10) ? 'Use at least 10 characters.' : null),
                  if (error != null) ...[
                    const SizedBox(height: 13),
                    Text(error!, style: const TextStyle(color: Color(0xFFFFD9CF), fontSize: 13)),
                  ],
                  const SizedBox(height: 22),
                  FilledButton(
                    onPressed: busy ? null : _submitAuth,
                    style: FilledButton.styleFrom(backgroundColor: const Color(0xFFF2EFD9), foregroundColor: oliveDark,
                      minimumSize: const Size.fromHeight(52), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                    child: busy ? const SizedBox(width: 21, height: 21, child: CircularProgressIndicator(strokeWidth: 2, color: oliveDark))
                      : Text(registering ? 'Create account' : 'Sign in', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                  ),
                  const SizedBox(height: 20),
                  const Text('Your student space, all in one place.', textAlign: TextAlign.center,
                    style: TextStyle(color: Color(0xFFDDE2CB), fontSize: 12)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _authTab(String label, bool active, VoidCallback onTap) => Expanded(
        child: TextButton(
          onPressed: onTap,
          style: TextButton.styleFrom(backgroundColor: active ? const Color(0xFFF2EFD9) : Colors.transparent,
            foregroundColor: active ? oliveDark : const Color(0xFFE0E4D2), padding: const EdgeInsets.symmetric(vertical: 12),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9))),
          child: Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
        ),
      );

  Widget _fieldLabel(String label) => Padding(
    padding: const EdgeInsets.only(bottom: 7),
    child: Text(label, style: const TextStyle(color: Color(0xFFF0F0E6), fontSize: 13, fontWeight: FontWeight.w600)),
  );

  Widget _authInput(TextEditingController controller, String hint, {required IconData icon,
    TextInputType keyboard = TextInputType.text, bool obscure = false, Widget? suffix,
    String? Function(String?)? validator}) => TextFormField(
      controller: controller,
      keyboardType: keyboard,
      obscureText: obscure,
      validator: validator,
      style: const TextStyle(color: ink, fontSize: 15),
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: const TextStyle(color: Color(0xFF8C9277), fontSize: 14),
        prefixIcon: Icon(icon, color: olive, size: 20),
        suffixIcon: suffix,
        filled: true,
        fillColor: const Color(0xFFF5F4E9),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 15),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(11), borderSide: BorderSide.none),
        errorStyle: const TextStyle(color: Color(0xFFFFD9CF)),
      ),
    );

  Widget _portalShell() {
    final pages = ['Home', 'My courses', 'Assignments', 'Schedule', 'Announcements'];
    final icons = [Icons.home_outlined, Icons.menu_book_outlined, Icons.checklist_outlined, Icons.calendar_month_outlined, Icons.campaign_outlined];
    final width = MediaQuery.sizeOf(context).width;
    final page = _selectedContent();
    return Scaffold(
      appBar: AppBar(
        backgroundColor: canvas,
        title: const _Brand(),
        actions: [
          if (width > 700) Padding(padding: const EdgeInsets.only(right: 14), child: Center(child: Text(student?['name'] ?? 'Student'))),
          IconButton(tooltip: 'Sign out', onPressed: _signOut, icon: const Icon(Icons.logout)),
          const SizedBox(width: 8),
        ],
      ),
      body: Row(children: [
        if (width >= 760) NavigationRail(
          selectedIndex: selectedPage,
          onDestinationSelected: (index) => setState(() => selectedPage = index),
          labelType: NavigationRailLabelType.all,
          backgroundColor: const Color(0xFFECEDE2),
          destinations: [for (var i = 0; i < pages.length; i++) NavigationRailDestination(icon: Icon(icons[i]), label: Text(pages[i]))],
        ),
        Expanded(child: page),
      ]),
      bottomNavigationBar: width < 760 ? NavigationBar(
        selectedIndex: selectedPage,
        onDestinationSelected: (index) => setState(() => selectedPage = index),
        destinations: [for (var i = 0; i < pages.length; i++) NavigationDestination(icon: Icon(icons[i]), label: pages[i]),],
      ) : null,
    );
  }

  Widget _selectedContent() {
    switch (selectedPage) {
      case 1: return _coursesPage();
      case 2: return _assignmentsPage();
      case 3: return _schedulePage();
      case 4: return _announcementsPage();
      default: return _homePage();
    }
  }

  List<Map<String, dynamic>> get _courses => (dashboard['courses'] as List? ?? []).cast<Map<String, dynamic>>();
  List<Map<String, dynamic>> get _assignments => (dashboard['assignments'] as List? ?? []).cast<Map<String, dynamic>>();
  List<Map<String, dynamic>> get _announcements => (dashboard['announcements'] as List? ?? []).cast<Map<String, dynamic>>();

  Widget _homePage() {
    final pending = _assignments.where((item) => item['completed'] != true).length;
    final name = (student?['name'] as String? ?? 'Student').split(' ').first;
    return _pageBody(ListView(padding: const EdgeInsets.all(24), children: [
      Text('YOUR CAMPUS, YOUR PACE', style: _eyebrow),
      const SizedBox(height: 10),
      Text('Hey, $name.', style: const TextStyle(fontSize: 30, fontWeight: FontWeight.bold, color: ink)),
      const SizedBox(height: 5),
      const Text('Make today a good one. You’ve got this.', style: TextStyle(color: Colors.black54)),
      const SizedBox(height: 23),
      Wrap(spacing: 12, runSpacing: 12, children: [
        _statCard('Enrolled courses', '${_courses.length}', Icons.menu_book_outlined),
        _statCard('To do', '$pending', Icons.checklist_outlined),
      ]),
      const SizedBox(height: 28),
      _sectionTitle('Your courses'),
      ..._courses.take(4).map(_courseTile),
      const SizedBox(height: 22),
      _sectionTitle('Coming up'),
      ..._assignments.where((item) => item['completed'] != true).take(4).map(_assignmentTile),
      const SizedBox(height: 22),
      _sectionTitle('Campus update'),
      if (_announcements.isNotEmpty) _announcementTile(_announcements.first),
    ]));
  }

  Widget _coursesPage() => _pageBody(ListView(padding: const EdgeInsets.all(24), children: [
    Text('YOUR LEARNING SPACE', style: _eyebrow), const SizedBox(height: 10),
    const Text('My courses', style: _pageTitle), const SizedBox(height: 18),
    ..._courses.map(_courseTile),
  ]));

  Widget _assignmentsPage() => _pageBody(ListView(padding: const EdgeInsets.all(24), children: [
    Text('ONE STEP AT A TIME', style: _eyebrow), const SizedBox(height: 10),
    const Text('Assignments', style: _pageTitle), const SizedBox(height: 18),
    ..._assignments.map(_assignmentTile),
  ]));

  Widget _schedulePage() => _pageBody(ListView(padding: const EdgeInsets.all(24), children: [
    Text('YOUR TIME, YOURS', style: _eyebrow), const SizedBox(height: 10),
    const Text('Schedule', style: _pageTitle), const SizedBox(height: 8),
    const Text('Your classes repeat each week.', style: TextStyle(color: Colors.black54)),
    const SizedBox(height: 18),
    ..._courses.map((course) => _surface(ListTile(
      leading: const CircleAvatar(backgroundColor: Color(0xFFE6E9D8), child: Icon(Icons.access_time, color: olive)),
      title: Text(course['title'] ?? ''), subtitle: Text('${course['code'] ?? ''} · ${course['schedule'] ?? ''}'),
    ))),
  ]));

  Widget _announcementsPage() => _pageBody(ListView(padding: const EdgeInsets.all(24), children: [
    Text('AROUND YOUR CAMPUS', style: _eyebrow), const SizedBox(height: 10),
    const Text('Announcements', style: _pageTitle), const SizedBox(height: 18),
    ..._announcements.map(_announcementTile),
  ]));

  static const _eyebrow = TextStyle(color: olive, fontSize: 12, fontWeight: FontWeight.bold, letterSpacing: 1.1);
  static const _pageTitle = TextStyle(fontSize: 28, fontWeight: FontWeight.bold, color: ink);

  Widget _pageBody(Widget child) => Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 1000), child: child));
  Widget _sectionTitle(String title) => Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: ink)));
  Widget _surface(Widget child) => Card(color: Colors.white, elevation: 0, margin: const EdgeInsets.only(bottom: 10), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: Color(0xFFE5E6DB))), child: child);

  Widget _statCard(String label, String value, IconData icon) => SizedBox(width: 225, child: _surface(Padding(
    padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Icon(icon, color: olive), const SizedBox(height: 13), Text(value, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.bold, color: ink)),
      Text(label, style: const TextStyle(color: Colors.black54)),
    ]),
  )));

  Widget _courseTile(Map<String, dynamic> course) => _surface(ListTile(
    leading: const CircleAvatar(backgroundColor: Color(0xFFE6E9D8), child: Icon(Icons.menu_book, color: olive)),
    title: Text(course['title'] ?? '', style: const TextStyle(fontWeight: FontWeight.w600)),
    subtitle: Text('${course['code'] ?? ''} · ${course['instructor'] ?? ''}\n${course['schedule'] ?? ''}'),
    isThreeLine: true,
  ));

  Widget _assignmentTile(Map<String, dynamic> item) => _surface(CheckboxListTile(
    activeColor: olive,
    value: item['completed'] == true,
    onChanged: (_) => _toggleAssignment(item['id'].toString()),
    title: Text(item['title'] ?? '', style: TextStyle(decoration: item['completed'] == true ? TextDecoration.lineThrough : null)),
    subtitle: Text('${item['course_code'] ?? ''} · ${_dueText(item['due_at'])} · ${item['kind'] ?? ''}'),
  ));

  String _dueText(dynamic raw) {
    if (raw == null) return 'Upcoming';
    final due = DateTime.tryParse(raw.toString())?.toLocal();
    if (due == null) return 'Upcoming';
    final days = DateTime(due.year, due.month, due.day).difference(DateTime.now()).inDays;
    if (days <= 0) return 'Due today';
    if (days == 1) return 'Due tomorrow';
    return 'Due ${due.month}/${due.day}';
  }

  Widget _announcementTile(Map<String, dynamic> item) => _surface(ListTile(
    leading: const CircleAvatar(backgroundColor: Color(0xFFF1F0E6), child: Icon(Icons.campaign_outlined, color: olive)),
    title: Text(item['title'] ?? ''), subtitle: Text(item['body'] ?? ''), isThreeLine: true,
  ));
}

class _Brand extends StatelessWidget {
  const _Brand({this.light = false});
  final bool light;

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
    Container(width: 36, height: 36, alignment: Alignment.center,
      decoration: BoxDecoration(color: light ? const Color(0x33FFFFFF) : olive, borderRadius: BorderRadius.circular(12)),
      child: Text('c.', style: TextStyle(color: light ? Colors.white : Colors.white, fontWeight: FontWeight.w800, fontSize: 22, letterSpacing: -2))),
    const SizedBox(width: 10), Text('campus', style: TextStyle(fontSize: 23, fontWeight: FontWeight.w800, letterSpacing: -1, color: light ? Colors.white : ink)),
    Text('.', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: light ? const Color(0xFFDDE2CB) : olive)),
  ]);
}
