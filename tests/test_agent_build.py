from agent.companion import build_companion, to_strands_messages
from agent import library


def test_companion_builds_with_four_tools(tables):
    from shared.models import SafetyVerdict
    from agent import context as ctx

    student = {"student_id": "stu-1", "institution_id": "demo-campus", "name": "Riya"}
    c = ctx.build_context(student, SafetyVerdict(risk_level=1, intent="venting"), "anxiety", "mood avg 5.0/10")
    agent = build_companion(student, [{"role": "user", "text": "hi"}, {"role": "assistant", "text": "hello"}], c)
    assert set(agent.tool_names) == {"get_recent_checkins", "search_cbt_library", "log_exercise", "request_human"}
    assert "Tele-MANAS 14416" in agent.system_prompt and "Riya" in agent.system_prompt


def test_history_alternates_and_starts_with_user():
    msgs = to_strands_messages([{"role": "assistant", "text": "a"}, {"role": "user", "text": "b"},
                                {"role": "user", "text": "c"}, {"role": "assistant", "text": "d"}])
    assert [m["role"] for m in msgs] == ["user", "assistant"] and msgs[0]["content"][0]["text"] == "b\nc"


def test_bundled_library_finds_the_right_technique():
    top = library.search("I keep thinking I'm useless after failing my exam", k=1)[0]["source"]
    assert top in {"technique-thought-record.md", "info-exam-stress.md"}
    assert library.search("can't sleep at night", k=1)[0]["source"] == "info-sleep-basics.md"
    assert library.search("panic attack racing heart before viva", k=2)
