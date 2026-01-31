const express = require('express')
const bcrypt = require('bcrypt')
const {open} = require('sqlite')
const sqlite3 = require('sqlite3')
const path = require('path')
const jwt = require('jsonwebtoken')

const app = express()

app.use(express.json())

let db = null

const dbPath = path.join(__dirname, 'twitterClone.db')

const initializeDBAndServer = async () => {
  db = await open({
    filename: dbPath,
    driver: sqlite3.Database,
  })
  app.listen(3000, () => {
    console.log('Server Running at http://localhost:3000/')
  })
}

initializeDBAndServer()

const authenticationToken = (request, response, next) => {
  let jwtToken
  const authHeader = request.headers['authorization']
  if (authHeader !== undefined) {
    jwtToken = authHeader.split(' ')[1]
  }
  if (jwtToken === undefined) {
    response.status(401)
    response.send('Invalid JWT Token')
  } else {
    jwt.verify(jwtToken, 'MY_SECRET_TOKEN', async (error, payload) => {
      if (error) {
        response.status(401)
        response.send('Invalid JWT Token')
      } else {
        request.username = payload.username
        next()
      }
    })
  }
}

const isUserFollowing = async (request, response, next) => {
  const {tweetId} = request.params
  const {username} = request
  const getUserQuery = `SELECT * FROM user WHERE username='${username}'`
  const dbUser = await db.get(getUserQuery)
  console.log(dbUser)
  const userId = dbUser.user_id
  const followingQuery = `SELECT following_user_id FROM follower WHERE follower_user_id=${userId}`
  const userFollowingData = await db.all(followingQuery)
  console.log(userFollowingData)
  const tweetUserIdQuery = `SELECT * FROM tweet WHERE tweet_id =${tweetId}`
  const tweetData = await db.get(tweetUserIdQuery)
  console.log(tweetData)
  if (tweetData !== undefined) {
    const tweetUserId = tweetData.user_id
    let isTweetUserIdInFollowingIds = false
    userFollowingData.forEach(each => {
      if (each['following_user_id'] === tweetUserId) {
        isTweetUserIdInFollowingIds = true
      }
    })
    if (isTweetUserIdInFollowingIds) {
      next()
    } else {
      response.status(401)
      response.send('Invalid Request')
    }
  } else {
    response.send('Tweet is not found')
    return
  }
}

//API-1
app.post('/register/', async (request, response) => {
  const {username, name, gender, password} = request.body
  const bcryptedPassword = await bcrypt.hash(password, 10)
  const selectedUserQuery = `SELECT * FROM user WHERE username='${username}'`
  const dbUser = await db.get(selectedUserQuery)
  if (dbUser === undefined) {
    if (password.length < 6) {
      response.status(400)
      response.send('Password is too short')
    } else {
      const newUserQuery = `INSERT INTO user (name,username,password,gender) VALUES ('${name}','${username}','${bcryptedPassword}','${gender}')`
      await db.run(newUserQuery)
      response.send('User created successfully')
    }
  } else {
    response.status(400)
    response.send('User already exists')
  }
})

//API-2
app.post('/login/', async (request, response) => {
  const {username, password} = request.body
  const selectedUserQuery = `SELECT * FROM user WHERE username='${username}'`
  const dbUser = await db.get(selectedUserQuery)
  if (dbUser === undefined) {
    response.status(400)
    response.send('Invalid user')
  } else {
    const isPasswordMatched = await bcrypt.compare(password, dbUser.password)
    if (isPasswordMatched) {
      const payload = {
        username: username,
      }
      const jwtToken = jwt.sign(payload, 'MY_SECRET_TOKEN')
      response.send({jwtToken})
    } else {
      response.status(400)
      response.send('Invalid password')
    }
  }
})

//API-3
app.get(
  '/user/tweets/feed/',
  authenticationToken,
  async (request, response) => {
    const {username} = request
    const selectUserIdQuery = `SELECT user_id from user where username ='${username}'`
    const selectUserId = await db.get(selectUserIdQuery)
    const userTweetsQuery = `SELECT user.username AS username, tweet.tweet AS tweet, tweet.date_time AS dateTime 
                            FROM follower INNER JOIN tweet ON follower.following_user_id=tweet.user_id
                            INNER JOIN user ON tweet.user_id= user.user_id
                            WHERE follower.follower_user_id=${selectUserId.user_id}
                            ORDER BY tweet.date_time DESC LIMIT 4`
    const userTweets = await db.all(userTweetsQuery)
    response.send(userTweets)
  },
)

//API-4
app.get('/user/following/', authenticationToken, async (request, response) => {
  const {username} = request
  const selectUserIdQuery = `SELECT user_id from user where username ='${username}'`
  const selectUserId = await db.get(selectUserIdQuery)
  console.log(selectUserId)
  const followingUsersNames = `SELECT user.name FROM follower INNER JOIN user ON follower.following_user_id=user.user_id where follower.follower_user_id=${selectUserId.user_id}`
  const following = await db.all(followingUsersNames)
  response.send(following)
})

//API-5
app.get('/user/followers/', authenticationToken, async (request, response) => {
  const {username} = request
  const selectUserIdQuery = `SELECT user_id from user where username ='${username}'`
  const selectUserId = await db.get(selectUserIdQuery)
  const followersUsersNames = `SELECT user.name FROM follower INNER JOIN user ON user.user_id = follower.follower_user_id where follower.following_user_id=${selectUserId.user_id}`
  const followers = await db.all(followersUsersNames)
  response.send(followers)
})

//API-6
app.get(
  '/tweets/:tweetId/',
  authenticationToken,
  isUserFollowing,
  async (request, response) => {
    const {tweetId} = request.params
    const query = `SELECT tweet, COUNT(reply.reply_id) AS replies,date_time as dateTime FROM tweet INNER JOIN reply ON tweet.tweet_id= reply.tweet_id WHERE tweet.tweet_id=${tweetId}`
    let data = await db.get(query)
    const likesQuery = `SELECT COUNT(*) AS likes FROM like WHERE tweet_id = ${tweetId}`
    const {likes} = await db.get(likesQuery)
    data.likes = likes
    response.send(data)
  },
)

//API-7
app.get(
  '/tweets/:tweetId/likes/',
  authenticationToken,
  isUserFollowing,
  async (request, response) => {
    const {tweetId} = request.params
    const query = `SELECT username FROM like NATURAL JOIN user WHERE tweet_id=${tweetId}`
    const data = await db.all(query)
    const userArrayData = data.map(each => each.username)
    response.send({likes: userArrayData})
  },
)

//API-8
app.get(
  '/tweets/:tweetId/replies/',
  authenticationToken,
  isUserFollowing,
  async (request, response) => {
    const {tweetId} = request.params
    const query = `SELECT name, reply FROM reply NATURAL JOIN user WHERE tweet_id =${tweetId}`
    const data = await db.all(query)
    response.send({replies: data})
  },
)

//API-9
app.get('/user/tweets/', authenticationToken, async (request, response) => {
  const {username} = request
  const getUserQuery = `SELECT * FROM user WHERE username ='${username}'`
  const dbUser = await db.get(getUserQuery)
  const userId = dbUser['user_id']

  const tweetLikeQuery = `SELECT tweet, COUNT() AS likes ,date_time as dateTime FROM tweet INNER JOIN like ON tweet.tweet_id = like.tweet_id WHERE tweet.user_id = ${userId} GROUP BY tweet.tweet_id`
  let likesData = await db.all(tweetLikeQuery)

  const tweetReplyQuery = `SELECT tweet, COUNT() AS replies FROM tweet INNER JOIN reply ON tweet.tweet_id= reply.tweet_id WHERE tweet.user_id= ${userId} GROUP BY tweet.tweet_id`
  const replyData = await db.all(tweetReplyQuery)
  likesData.forEach(each => {
    for (let data of replyData) {
      if (data.tweet === each.tweet) {
        each.replies = data.replies
        break
      }
    }
  })
  response.send(likesData)
})

//API-10
app.post('/user/tweets/', authenticationToken, async (request, response) => {
  const {tweet} = request.body
  const {username} = request
  const getUserQuery = `SELECT * FROM user WHERE username = '${username}'`
  const dbUser = await db.get(getUserQuery)
  const userId = dbUser['user_id']
  const postQuery = `INSERT INTO tweet (tweet,user_id) VALUES('${tweet}',${userId})`
  await db.run(postQuery)
  response.send('Created a Tweet')
})

//API-11
app.delete(
  '/tweets/:tweetId/',
  authenticationToken,
  async (request, response) => {
    const {tweetId} = request.params
    const {username} = request
    const getUserQuery = `SELECT * FROM user WHERE username='${username}'`
    const dbUser = await db.get(getUserQuery)
    const userId = dbUser['user_id']
    console.log(userId)
    const userTweetQuery = `SELECT tweet_id ,user_id FROM tweet WHERE user_id=${userId}`
    const userTweets = await db.all(userTweetQuery)
    console.log(userTweets)
    let isTweetUsers = false

    userTweets.forEach(each => {
      if (each['tweet_id'] === parseInt(tweetId)) {
        isTweetUsers = true
      }
    })
    if (isTweetUsers) {
      const deleteQuery = `DELETE FROM tweet WHERE tweet_id=${tweetId}`
      await db.run(deleteQuery)
      response.send('Tweet Removed')
    } else {
      response.status(401)
      response.send('Invalid Request')
    }
  },
)

module.exports = app
