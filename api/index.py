import os
import json
import math
import re
from collections import Counter
from flask import Flask, request, jsonify
from flask_cors import CORS
from google import genai

app = Flask(__name__)
CORS(app)

# PATH TO DATA
# Vercel deploys the files inside the repository. The path 'data/processed/ashish_kapoor_brain.json'
# will be accessible relative to the root of the project.
BRAIN_FILE_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'processed', 'ashish_kapoor_brain.json')

# --- LIGHTWEIGHT BM25 SEARCH ENGINE ---
def tokenize(text):
    return re.findall(r'\w+', text.lower())

def perform_search(query, kb, k1=1.5, b=0.75):
    """
    Finds the best matching concept in the knowledge base using BM25.
    """
    query_tokens = tokenize(query)
    if not query_tokens or not kb:
        return None, 0.0

    # Tokenize document fields
    tokenized_docs = []
    for item in kb:
        # Boost topic name relative to content
        document_text = (item.get('topic', '') + ' ') * 3 + item.get('content', '')
        tokenized_docs.append(tokenize(document_text))

    doc_lengths = [len(doc) for doc in tokenized_docs]
    avg_doc_len = sum(doc_lengths) / len(doc_lengths) if doc_lengths else 1

    # Document frequencies
    df = Counter()
    for doc in tokenized_docs:
        df.update(set(doc))

    num_docs = len(kb)

    # Compute BM25 scores
    scores = []
    for i, doc in enumerate(tokenized_docs):
        score = 0.0
        doc_counter = Counter(doc)
        doc_len = doc_lengths[i]

        for token in query_tokens:
            if token in df:
                # IDF
                idf = math.log((num_docs - df[token] + 0.5) / (df[token] + 0.5) + 1.0)
                # TF
                tf = doc_counter[token]
                # BM25 fraction
                num = tf * (k1 + 1.0)
                den = tf + k1 * (1.0 - b + b * (doc_len / avg_doc_len))
                score += idf * (num / den)
        
        scores.append(score)

    max_score = max(scores) if scores else 0.0
    best_index = scores.index(max_score) if scores else 0
    
    return kb[best_index], max_score

# --- CORE GENERATION LOGIC ---
def generate_socratic_response(concept, story_text, api_key):
    """
    Queries Google Gemini to generate a Socratic explanation.
    """
    client = genai.Client(api_key=api_key)
    
    if story_text:
        prompt = f"""
        You are Ashiesh Kapoor, a physics mentor who hates rote memorization and loves deep intuition.
        
        The Student is confused about: "{concept}"
        
        I have retrieved this relevant story/analogy from the archives:
        "{story_text}"
        
        YOUR TASK:
        Explain the concept to the student using this story.
        1. Do NOT start with definitions. Start with the story or the physical intuition.
        2. Be conversational, encouraging, and slightly philosophical (like a mentor).
        3. Use bolding (e.g. **insight**) for key 'aha!' moments.
        4. Provide the final Socratic reflective question at the very end, prefixed by "REFLECTIVE_QUESTION:" so I can parse it.
        
        Keep the explanation under 200 words.
        """
    else:
        prompt = f"""
        You are Ashiesh Kapoor, a physics mentor who hates rote memorization and loves deep intuition.
        
        The Student is confused about: "{concept}"
        
        I did not find a matching analogy in the archives.
        
        YOUR TASK:
        Explain this concept to the student by inventing a brand new, memorable analogy or story.
        1. Do NOT start with definitions. Start with your story or the physical intuition.
        2. Be conversational, encouraging, and slightly philosophical (like a mentor).
        3. Use bolding (e.g. **insight**) for key 'aha!' moments.
        4. Provide the final Socratic reflective question at the very end, prefixed by "REFLECTIVE_QUESTION:" so I can parse it.
        
        Keep the explanation under 200 words.
        """
        
    response = client.models.generate_content(
        model='gemini-3.5-flash',
        contents=prompt,
    )
    return response.text

# --- API ROUTES ---
@app.route('/api/query', methods=['POST'])
def query_concept():
    data = request.get_json() or {}
    query = data.get('query', '').strip()
    
    if not query:
        return jsonify({"error": "Query cannot be empty"}), 400
        
    # Check for custom Gemini API Key in Headers, then fallback to Env Var
    api_key = request.headers.get('X-Gemini-Key') or os.environ.get('GEMINI_API_KEY')
    
    if not api_key:
        return jsonify({
            "error": "Missing Gemini API Key. Please add GEMINI_API_KEY to Vercel Environment Variables, or supply it via Settings in the UI."
        }), 401
        
    # Load knowledge base
    try:
        if not os.path.exists(BRAIN_FILE_PATH):
            return jsonify({"error": f"Knowledge base file not found at {BRAIN_FILE_PATH}. Run refinery.py first."}), 500
            
        with open(BRAIN_FILE_PATH, 'r', encoding='utf-8') as f:
            kb = json.load(f)
    except Exception as e:
        return jsonify({"error": f"Error loading knowledge base: {str(e)}"}), 500

    # Search concepts
    best_match, score = perform_search(query, kb)
    
    # We set a threshold for matching. If BM25 score is very low, we treat it as no matching analogy.
    # A score below 0.1 usually means no keywords match.
    matched_story = None
    source = None
    topic = query.title()
    
    if best_match and score >= 0.1:
        matched_story = best_match.get('content')
        source = best_match.get('lesson')
        topic = best_match.get('topic')
        
    # Generate Socratic explanation
    try:
        raw_response = generate_socratic_response(query, matched_story, api_key)
        
        # Parse reflective question
        explanation = raw_response
        reflective_question = None
        
        if "REFLECTIVE_QUESTION:" in raw_response:
            parts = raw_response.split("REFLECTIVE_QUESTION:")
            explanation = parts[0].strip()
            reflective_question = parts[1].strip()
            
        return jsonify({
            "topic": topic,
            "explanation": explanation,
            "reflective_question": reflective_question,
            "source": source or "AI Generated Analogy",
            "original_text": matched_story or f"No specific archive text found. Gemini generated this analogy dynamically for: {query}."
        })
        
    except Exception as e:
        return jsonify({"error": f"Gemini API Error: {str(e)}"}), 500

# Route for sanity check/health check
@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({"status": "online", "kb_exists": os.path.exists(BRAIN_FILE_PATH)})

# Default route for local flask testing
@app.route('/', defaults={'path': ''})
@app.route('/<path:path>')
def catch_all(path):
    return jsonify({"message": "Please call API endpoints at /api/query"}), 404

if __name__ == '__main__':
    app.run(port=5000, debug=True)
