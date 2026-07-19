import os
from google import genai

api_key = os.environ.get("GEMINI_API_KEY", "")
client = genai.Client(api_key=api_key)

try:
    response = client.models.generate_content(
        model='gemini-3.5-flash',
        contents='Explain quantum mechanics in 1 sentence.'
    )
    print("Success:", response.text)
except Exception as e:
    print("Error:", e)
